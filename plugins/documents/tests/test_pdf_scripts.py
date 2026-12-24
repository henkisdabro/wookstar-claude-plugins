"""Tests for the pdf-processing-pro scripts, run through their command lines.

    uv run --no-project --with pytest --with 'pypdf[crypto]' --with pdfplumber \
        --with pandas --with openpyxl pytest plugins/documents/tests
"""

import _pyio
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from pypdf import PdfReader, PdfWriter
from pypdf.generic import (ArrayObject, DecodedStreamObject, DictionaryObject, IndirectObject,
                           NameObject, NullObject, NumberObject, TextStringObject)

SCRIPTS = Path(__file__).parents[1] / 'skills/pdf-processing-pro/scripts'
sys.path.insert(0, str(SCRIPTS))

REQUIRED, MULTILINE, COMBO, EDITABLE_COMBO = 2, 1 << 12, 1 << 17, (1 << 17) | (1 << 18)


def run(script, *args):
    return subprocess.run([sys.executable, str(SCRIPTS / script), *map(str, args)],
                          capture_output=True, text=True, encoding='utf-8')


def pdf_object(value):
    """Turn plain Python values into pypdf objects; strings starting with / are names."""
    if isinstance(value, dict):
        return DictionaryObject({NameObject(k): pdf_object(v) for k, v in value.items()})
    if isinstance(value, list):
        return ArrayObject([pdf_object(v) for v in value])
    if isinstance(value, int):
        return NumberObject(value)
    if type(value) is str:
        return NameObject(value) if value.startswith('/') else TextStringObject(value)
    return value


def add_page(writer, content='', fonts=True):
    page = writer.add_blank_page(300, 400)
    stream = DecodedStreamObject()
    stream.set_data(content.encode())
    page[NameObject('/Contents')] = writer._add_object(stream)
    if fonts:
        page[NameObject('/Resources')] = pdf_object({'/Font': {'/F1': {
            '/Type': '/Font', '/Subtype': '/Type1', '/BaseFont': '/Helvetica',
            '/Encoding': '/WinAnsiEncoding'}}})
    return page


def text(value):
    return f'BT /F1 12 Tf 30 350 Td ({value}) Tj ET'


def make_form(path, *fields, xfa=False):
    """Write a form. A field is (name, attributes) or (name, attributes, child fields).

    Every field without children gets a widget on page `page` (default 0).
    """
    writer = PdfWriter()
    widgets = {}
    pages = 1 + max([attrs.get('page', 0) for _, attrs, *_ in fields])
    for number in range(pages):
        add_page(writer, text(f'page {number + 1}'))

    def build(spec, parent=None):
        name, attrs, *children = spec
        field = pdf_object({'/T': name, **{k: v for k, v in attrs.items() if k != 'page'}})
        ref = writer._add_object(field)
        if parent is not None:
            field[NameObject('/Parent')] = parent
        if children:
            field[NameObject('/Kids')] = ArrayObject([build(c, ref) for c in children[0]])
        else:
            page = writer.pages[attrs.get('page', 0)]
            top = 300 - 25 * len(widgets)
            widgets[name] = ref
            field.update(pdf_object({'/Type': '/Annot', '/Subtype': '/Widget',
                                     '/Rect': [20, top - 20, 220, top], '/P': page.indirect_reference}))
            page.setdefault(NameObject('/Annots'), ArrayObject()).append(ref)
        return ref

    refs = [build(f) for f in fields]
    form = {'/Fields': ArrayObject(refs), '/DA': TextStringObject('/Helv 10 Tf 0 g'),
            '/DR': {'/Font': {'/Helv': {'/Type': '/Font', '/Subtype': '/Type1',
                                        '/BaseFont': '/Helvetica', '/Encoding': '/WinAnsiEncoding'}}}}
    if xfa:
        packet = DecodedStreamObject()
        packet.set_data(b'<xdp>original answers</xdp>')
        form['/XFA'] = writer._add_object(packet)
    writer._root_object[NameObject('/AcroForm')] = writer._add_object(pdf_object(form))
    writer.write(path)
    return path


def field_objects(path):
    return {name: field.indirect_reference.get_object()
            for name, field in PdfReader(path).get_fields().items()}


def values(path):
    return {name: field.get('/V') for name, field in field_objects(path).items()}


@pytest.fixture
def fill(tmp_path):
    def _fill(form, data, *flags):
        data_path = tmp_path / 'data.json'
        data_path.write_text(json.dumps(data), encoding='utf-8')
        output = tmp_path / 'filled.pdf'
        output.unlink(missing_ok=True)
        return run('fill_form.py', form, data_path, output, *flags), output
    return _fill


@pytest.fixture
def check(tmp_path):
    """Analyse a form, then validate data against the schema."""
    def _check(form, data):
        schema, data_path = tmp_path / 'schema.json', tmp_path / 'check.json'
        analysed = run('analyze_form.py', form, '--output', schema)
        assert analysed.returncode == 0, analysed.stderr
        data_path.write_text(json.dumps(data), encoding='utf-8')
        return run('validate_form.py', data_path, schema), json.loads(schema.read_text())
    return _check


# --- filling

def test_filling_writes_every_value_and_counts_it(tmp_path, fill):
    form = make_form(tmp_path / 'f.pdf', ('city', {'/FT': '/Tx'}),
                     ('spouse', {}, [('name', {'/FT': '/Tx'})]))
    result, output = fill(form, {'city': 'Perth', 'spouse.name': 'Bob'}, '--validate')
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout)['fields_written'] == 2
    filled = values(output)
    assert (filled['city'], filled['spouse.name']) == ('Perth', 'Bob')
    text_drawn = field_objects(output)['city']['/AP']['/N'].get_data()
    assert b'Perth' in text_drawn


@pytest.mark.parametrize('data, expected', [
    ({'name': 'Ann'}, ('Ann', None)),
    ({'spouse.name': 'Bob', 'name': 'Ann'}, ('Ann', 'Bob')),
    ({'name': 'Ann', 'spouse.name': 'Bob'}, ('Ann', 'Bob')),
    ({'spouse.name': 'Bob'}, (None, 'Bob')),
])
def test_a_value_goes_only_to_the_field_with_that_full_name(tmp_path, fill, data, expected):
    form = make_form(tmp_path / 'f.pdf', ('name', {'/FT': '/Tx'}),
                     ('spouse', {}, [('name', {'/FT': '/Tx'})]))
    result, output = fill(form, data)
    assert result.returncode == 0, result.stderr
    filled = values(output)
    assert (filled['name'], filled['spouse.name']) == expected
    assert all('/TM' not in field for field in field_objects(output).values())


@pytest.mark.parametrize('name', ['typo', 'street'])
def test_a_name_the_form_does_not_have_is_reported_not_counted(tmp_path, fill, name):
    form = make_form(tmp_path / 'f.pdf', ('addr', {}, [('street', {'/FT': '/Tx'})]))
    result, output = fill(form, {name: 'x'})
    assert json.loads(result.stdout)['fields_written'] == 0
    assert name in result.stderr
    assert values(output)['addr.street'] is None


def test_fields_that_inherit_their_type_are_filled(tmp_path, fill, check):
    form = make_form(tmp_path / 'f.pdf',
                     ('addr', {'/FT': '/Tx', '/Ff': REQUIRED}, [('street', {}), ('city', {})]))
    data = {'addr.street': '1 High St', 'addr.city': 'Perth'}
    validated, schema = check(form, data)
    assert validated.returncode == 0, validated.stdout
    assert {name: field['type'] for name, field in schema.items()} == {
        'addr.street': 'text', 'addr.city': 'text'}
    assert all(field['required'] for field in schema.values())
    result, output = fill(form, data, '--validate')
    assert result.returncode == 0, result.stderr
    assert values(output)['addr.street'] == '1 High St'
    assert b'1 High St' in field_objects(output)['addr.street']['/AP']['/N'].get_data()


def test_null_leaves_a_field_empty(tmp_path, fill):
    form = make_form(tmp_path / 'f.pdf', ('first', {'/FT': '/Tx'}), ('middle', {'/FT': '/Tx'}))
    result, output = fill(form, {'first': 'Ann', 'middle': None}, '--validate')
    assert json.loads(result.stdout)['fields_written'] == 1
    assert values(output)['middle'] is None


def test_xfa_copy_is_removed_and_reported(tmp_path, fill):
    form = make_form(tmp_path / 'f.pdf', ('city', {'/FT': '/Tx'}), xfa=True)
    result, output = fill(form, {'city': 'Perth'})
    assert result.returncode == 0
    assert 'XFA' in result.stderr
    assert '/XFA' not in PdfReader(output).root_object['/AcroForm']

    run('flatten_form.py', form, tmp_path / 'flat.pdf')
    assert '/XFA' not in PdfReader(tmp_path / 'flat.pdf').root_object['/AcroForm']


@pytest.mark.parametrize('value, redraw', [('Zoë', False), ('Żółć 日本', True)])
def test_letters_the_form_font_lacks_are_redrawn_by_the_viewer(tmp_path, fill, value, redraw):
    form = make_form(tmp_path / 'f.pdf', ('full_name', {'/FT': '/Tx'}))
    result, output = fill(form, {'full_name': value})
    assert result.returncode == 0
    assert values(output)['full_name'] == value
    assert PdfReader(output).root_object['/AcroForm']['/NeedAppearances'] == redraw
    assert ('full_name' in result.stderr) is redraw


def test_checkbox_and_radio_group_show_the_chosen_state(tmp_path, fill):
    def states(name):
        empty = DecodedStreamObject()
        return {'/AP': {'/N': {name: empty, '/Off': empty}}, '/AS': '/Off'}

    writer = PdfWriter(clone_from=make_form(
        tmp_path / 'f.pdf', ('agree', {'/FT': '/Btn', **states('/Yes')}),
        ('contact', {'/FT': '/Btn', '/Ff': 1 << 15}, [('a', states('/email')), ('b', states('/post'))])))
    group = writer._root_object['/AcroForm']['/Fields'][1].get_object()
    buttons = [kid.get_object() for kid in group['/Kids']]
    for button in buttons:
        del button['/T']  # radio buttons are widgets of one field, not fields
    form = tmp_path / 'buttons.pdf'
    writer.write(form)

    result, output = fill(form, {'agree': True, 'contact': '/post'}, '--validate', '--flatten')
    assert json.loads(result.stdout)['fields_written'] == 2, result.stderr
    fields = field_objects(output)
    assert fields['agree']['/AS'] == '/Yes'
    assert fields['contact']['/V'] == '/post'
    assert [kid.get_object()['/AS'] for kid in fields['contact']['/Kids']] == ['/Off', '/post']


# --- read-only

@pytest.mark.parametrize('how', ['fill --flatten', 'flatten_form'])
def test_flattening_locks_nested_fields(tmp_path, fill, how):
    form = make_form(tmp_path / 'f.pdf', ('person', {}, [
        ('name', {'/FT': '/Tx', '/Ff': REQUIRED}),
        ('notes', {'/FT': '/Tx', '/Ff': MULTILINE}),
        ('age', {'/FT': '/Tx'}),
    ]))
    if how == 'flatten_form':
        output = tmp_path / 'flat.pdf'
        result = run('flatten_form.py', form, output)
        assert json.loads(result.stdout)['fields_flattened'] == 3
    else:
        result, output = fill(form, {'person.name': 'Ann'}, '--flatten')
    assert result.returncode == 0, result.stderr
    fields = field_objects(output)
    assert [fields[f'person.{n}']['/Ff'] for n in ('name', 'notes', 'age')] == [3, 4097, 1]


# --- analysing and validating

def test_length_limit_and_position_are_reported_and_checked(tmp_path, fill, check):
    form = make_form(tmp_path / 'f.pdf', ('postcode', {'/FT': '/Tx', '/MaxLen': 5}))
    validated, schema = check(form, {'postcode': '1234567890'})
    assert schema['postcode']['max_length'] == 5
    assert schema['postcode']['position'] == {
        'x0': 20, 'y0': 280, 'x1': 220, 'y1': 300, 'width': 200, 'height': 20}
    assert validated.returncode == 4
    result, output = fill(form, {'postcode': '1234567890'}, '--validate')
    assert result.returncode == 4
    assert 'max length 5' in result.stderr
    assert not output.exists()


@pytest.mark.parametrize('data, code', [
    ({'agree': False, 'qty': 0}, 0),
    ({'agree': True}, 4),
    ({'agree': True, 'qty': ''}, 4),
    ({'agree': True, 'qty': 1, 'country': 'US'}, 0),
    ({'agree': True, 'qty': 1, 'country': 'XX'}, 4),
    ({'agree': True, 'qty': 1, 'country': 'United States'}, 4),
    ({'agree': True, 'qty': 1, 'colour': 'teal'}, 0),
    ({'agree': True, 'qty': 1, 'office': 'x'}, 4),
    ({'agree': True, 'qty': 1, 'typo': 'x'}, 4),
])
def test_both_validators_give_the_same_verdict(tmp_path, fill, check, data, code):
    form = make_form(
        tmp_path / 'f.pdf',
        ('agree', {'/FT': '/Btn', '/Ff': REQUIRED}),
        ('qty', {'/FT': '/Tx', '/Ff': REQUIRED}),
        ('country', {'/FT': '/Ch', '/Ff': COMBO, '/Opt': [['US', 'United States'], ['CA', 'Canada']]}),
        ('colour', {'/FT': '/Ch', '/Ff': EDITABLE_COMBO, '/Opt': ['red', 'blue']}),
        ('office', {'/FT': '/Tx', '/Ff': 1}),
    )
    validated, schema = check(form, data)
    assert schema['country']['options'] == ['US', 'CA']
    assert schema['colour']['options'] == ['red', 'blue']
    assert validated.returncode == code, validated.stdout
    assert fill(form, data, '--validate')[0].returncode == code


@pytest.mark.parametrize('flags', [COMBO, 0], ids=['dropdown', 'list box'])
def test_value_label_options_store_the_value_and_show_the_label(tmp_path, fill, flags):
    options = [['US', 'United States'], ['CA', 'Canada']]
    form = make_form(tmp_path / 'f.pdf', ('country', {'/FT': '/Ch', '/Ff': flags, '/Opt': options}))
    result, output = fill(form, {'country': 'CA'}, '--validate')
    assert result.returncode == 0, result.stderr
    field = field_objects(output)['country']
    assert field['/V'] == 'CA'
    assert [list(pair) for pair in field['/Opt']] == options
    assert b'Canada' in field['/AP']['/N'].get_data()


# --- splitting and merging

def linked_pdf(path):
    """Five pages; the first has a link to each of the others and a button to the second."""
    writer = PdfWriter()
    for number in range(1, 6):
        add_page(writer, text(f'SECRET page {number}'))
    first, *others = writer.pages
    first[NameObject('/Annots')] = ArrayObject([writer._add_object(pdf_object({
        '/Type': '/Annot', '/Subtype': '/Link', '/Rect': [0, 0, 10, 10],
        '/Dest': [page.indirect_reference, '/Fit']})) for page in others])
    first['/Annots'].append(writer._add_object(pdf_object({
        '/Type': '/Annot', '/Subtype': '/Widget', '/FT': '/Btn', '/T': 'next', '/Ff': 1 << 16,
        '/Rect': [20, 20, 40, 40], '/A': {'/S': '/GoTo', '/D': [others[0].indirect_reference, '/Fit']}})))
    writer.write(path)
    return path


def page_objects(path):
    """Every page object stored in the file, whether or not the page tree lists it."""
    reader = PdfReader(path)
    objects = [reader.get_object(n) for n in range(1, reader.trailer['/Size'])]
    return [o for o in objects if isinstance(o, DictionaryObject) and o.get('/Type') == '/Page']


def stored_text(path):
    reader = PdfReader(path)
    objects = [reader.get_object(n) for n in range(1, reader.trailer['/Size'])]
    return b'\n'.join(o.get_data() for o in objects if hasattr(o, 'get_data'))


def test_a_split_page_holds_only_that_page(tmp_path):
    result = run('split_pdf.py', linked_pdf(tmp_path / 'doc.pdf'), '--output-dir', tmp_path / 'pages')
    assert result.returncode == 0, result.stderr
    files = sorted((tmp_path / 'pages').iterdir())
    assert [f.name for f in files] == [f'doc_page_00{n}.pdf' for n in range(1, 6)]
    for number, path in enumerate(files, 1):
        assert len(page_objects(path)) == 1
        assert f'SECRET page {number}' in PdfReader(path).pages[0].extract_text()
    assert b'SECRET page 2' not in stored_text(files[0])


def test_a_split_form_page_keeps_its_own_fields_only(tmp_path, fill):
    form = make_form(tmp_path / 'f.pdf', ('first', {'/FT': '/Tx'}),
                     ('second', {'/FT': '/Tx', 'page': 1}), xfa=True)
    writer = PdfWriter(clone_from=form)
    acro_form = writer._root_object['/AcroForm']
    acro_form[NameObject('/CO')] = ArrayObject(acro_form['/Fields'])  # calculation order: both fields
    writer.write(form)

    assert run('split_pdf.py', form, '--output-dir', tmp_path / 'pages').returncode == 0
    page = tmp_path / 'pages/f_page_001.pdf'
    assert list(field_objects(page)) == ['first']
    assert len(page_objects(page)) == 1
    assert b'original answers' not in stored_text(page)
    result, output = fill(page, {'first': 'Ann'}, '--validate')
    assert result.returncode == 0, result.stderr
    assert values(output)['first'] == 'Ann'


def test_merging_filled_copies_keeps_every_copys_values(tmp_path, fill):
    form = make_form(tmp_path / 'f.pdf', ('name', {'/FT': '/Tx'}))
    copies = []
    for person in ('Ann', 'Bob', 'Cat'):
        _, output = fill(form, {'name': person})
        copies.append(output.rename(tmp_path / f'{person}.pdf'))
    pair, pack = tmp_path / 'pair.pdf', tmp_path / 'pack.pdf'
    assert run('merge_pdfs.py', *copies[:2], '--output', pair).returncode == 0
    result = run('merge_pdfs.py', pair, copies[2], '--output', pack)
    assert result.returncode == 0, result.stderr
    assert 'Cat.pdf' in result.stderr
    assert len(PdfReader(pack).pages) == 3
    assert [v for v in values(pack).values() if v] == ['Ann', 'Bob', 'Cat']


def test_merging_forms_without_a_clash_keeps_the_field_names(tmp_path):
    a = make_form(tmp_path / 'a.pdf', ('name', {'/FT': '/Tx'}))
    b = make_form(tmp_path / 'b.pdf', ('date', {'/FT': '/Tx'}))
    result = run('merge_pdfs.py', a, b, '--output', tmp_path / 'm.pdf')
    assert json.loads(result.stdout)['total_pages'] == 2
    assert result.stderr == ''
    assert list(values(tmp_path / 'm.pdf')) == ['name', 'date']


# --- unreadable and encrypted input

@pytest.mark.parametrize('dead', ['null', 'missing object'])
@pytest.mark.parametrize('place', ['entry in /Fields', 'entry in /Kids', '/Kids', '/Fields', '/AcroForm'])
def test_dead_form_entries_do_not_stop_the_scripts(tmp_path, place, dead):
    form = make_form(tmp_path / 'f.pdf', ('name', {'/FT': '/Tx'}), ('group', {}, [('kid', {'/FT': '/Tx'})]))
    writer = PdfWriter(clone_from=form)
    root = writer._root_object
    fields = root['/AcroForm']['/Fields']
    group = fields[1].get_object()
    nothing = NullObject() if dead == 'null' else IndirectObject(9999, 0, writer)
    if place == 'entry in /Fields':
        fields.insert(0, nothing)
    elif place == 'entry in /Kids':
        group['/Kids'].insert(0, nothing)
    else:
        owner = {'/Kids': group, '/Fields': root['/AcroForm'], '/AcroForm': root}[place]
        owner[NameObject(place)] = nothing
    writer.write(form)

    validated = run('validate_pdf.py', form)
    assert validated.returncode == 0, validated.stdout
    assert json.loads(validated.stdout)['form_fields'] == (0 if place in ('/Fields', '/AcroForm') else 2)
    assert run('split_pdf.py', form, '--output-dir', tmp_path / 'pages').returncode == 0
    # The same file twice, so the second copy's fields are renamed as well.
    merged = run('merge_pdfs.py', form, form, '--output', tmp_path / 'm.pdf')
    assert merged.returncode == 0, merged.stderr
    assert len(PdfReader(tmp_path / 'm.pdf').pages) == 2


@pytest.mark.parametrize('damage', ['garbage', 'truncated', 'empty'])
def test_an_unreadable_pdf_is_invalid_input(tmp_path, damage):
    good = make_form(tmp_path / 'good.pdf', ('name', {'/FT': '/Tx'}))
    bad = tmp_path / 'bad.pdf'
    bad.write_bytes({'garbage': b'this is not a pdf\n' * 5,
                     'truncated': good.read_bytes()[:200], 'empty': b''}[damage])
    data = tmp_path / 'd.json'
    data.write_text('{}')
    out = tmp_path / 'out.pdf'
    codes = {args[0]: run(*args).returncode for args in [
        ('analyze_form.py', bad), ('fill_form.py', bad, data, out), ('flatten_form.py', bad, out),
        ('merge_pdfs.py', good, bad, '--output', out), ('split_pdf.py', bad, '--output-dir', tmp_path / 'p'),
        ('extract_text.py', bad), ('extract_tables.py', bad)]}
    assert set(codes.values()) == {2}, codes
    assert run('validate_pdf.py', bad).returncode == 4


def test_aes_encrypted_pdf_opens_with_the_declared_dependencies(tmp_path):
    """Runs through `uv run`, so the script's own dependency block is what gets installed."""
    writer = PdfWriter(clone_from=make_form(tmp_path / 'f.pdf', ('name', {'/FT': '/Tx'})))
    writer.encrypt(user_password='', owner_password='owner', algorithm='AES-256')
    locked = tmp_path / 'locked.pdf'
    writer.write(locked)
    codes = {}
    for script, *args in [('analyze_form.py', locked), ('validate_pdf.py', locked),
                          ('flatten_form.py', locked, tmp_path / 'o.pdf'),
                          ('split_pdf.py', locked, '--output-dir', tmp_path / 'p'),
                          ('merge_pdfs.py', locked, locked, '--output', tmp_path / 'm.pdf')]:
        codes[script] = subprocess.run(['uv', 'run', '--script', SCRIPTS / script, *args],
                                       capture_output=True).returncode
    assert set(codes.values()) == {0}, codes


# --- text and tables

def ruled_table(path):
    lines = [f'{x} 200 m {x} 260 l S' for x in (20, 120, 220)]
    lines += [f'20 {y} m 220 {y} l S' for y in (200, 230, 260)]
    cells = [(30, 240, 'Item'), (130, 240, 'Price'), (30, 210, 'Tea'), (130, 210, '4.50')]
    lines += [f'BT /F1 10 Tf {x} {y} Td ({value}) Tj ET' for x, y, value in cells]
    writer = PdfWriter()
    add_page(writer, '\n'.join(lines))
    writer.write(path)
    return path


def test_extracting_text_and_tables(tmp_path):
    pdf = ruled_table(tmp_path / 't.pdf')
    assert run('extract_text.py', pdf).stdout == 'Item Price\nTea 4.50\n'
    assert run('extract_tables.py', pdf, '--output', tmp_path / 't.csv').returncode == 0
    assert (tmp_path / 't.csv').read_bytes() == b'Item,Price\nTea,4.50\n'
    assert run('extract_tables.py', pdf, '--pages', '2').returncode == 2


def test_csv_line_endings_are_not_doubled_on_windows(tmp_path, monkeypatch):
    import extract_tables

    # _pyio translates line endings from os.linesep, as the built-in open() does on Windows.
    monkeypatch.setattr(os, 'linesep', '\r\n')
    monkeypatch.setattr(extract_tables, 'open', _pyio.open, raising=False)
    frame = extract_tables.pd.DataFrame({'a': [1]})
    extract_tables.write_output([frame], str(tmp_path / 't.csv'), 'csv')
    assert (tmp_path / 't.csv').read_bytes() == b'a\r\n1\r\n'
