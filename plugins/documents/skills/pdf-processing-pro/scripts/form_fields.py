"""AcroForm helpers shared by the form scripts. Not a script itself."""

from typing import List, Tuple

from pypdf.generic import DictionaryObject, NameObject, NumberObject


def form_fields(pdf) -> List[Tuple[str, DictionaryObject]]:
    """Full name and object of every field that can hold a value.

    Takes a PdfReader or PdfWriter. Fields that only group other fields are left out.
    A list, not a dict, because a form may hold several fields of the same name.
    """
    found: List[Tuple[str, DictionaryObject]] = []
    seen = set()

    def visit(refs, prefix: str) -> None:
        for ref in refs:
            field = ref.get_object()
            if '/T' not in field and '/TM' not in field:
                continue
            if id(field) in seen:
                continue
            seen.add(id(field))
            # /TM replaces the whole dotted name, as in pypdf's own naming.
            name = str(field['/TM']) if '/TM' in field else f"{prefix}{field['/T']}"
            kids = field['/Kids'] if '/Kids' in field else []
            if any('/T' in kid.get_object() for kid in kids):
                visit(kids, f'{name}.')
            else:
                found.append((name, field))

    acro_form = pdf.root_object.get('/AcroForm')
    acro_form = acro_form.get_object() if acro_form is not None else None
    if acro_form and '/Fields' in acro_form:
        visit(acro_form['/Fields'], '')
    return found


def choice_options(field: DictionaryObject) -> List[Tuple[str, str]]:
    """The options of a choice field as (value the form stores, label on the page)."""
    pairs = []
    for option in field.get_inherited('/Opt') or []:
        option = option.get_object()
        if isinstance(option, list):
            stored, label = (str(part.get_object()) for part in option)
        else:
            stored = label = str(option)
        pairs.append((stored, label))
    return pairs


def set_fields_readonly(writer) -> int:
    """Set the read-only flag (bit 1 of /Ff) on every field. Returns the field count."""
    fields = form_fields(writer)
    for _, field in fields:
        # A field's own /Ff hides its parent's, so the inherited flags are copied down.
        flags = int(field.get_inherited('/Ff', 0) or 0)
        field[NameObject('/Ff')] = NumberObject(flags | 1)
    return len(fields)


def remove_xfa(writer) -> bool:
    """Drop the XFA copy of the form, which some viewers show instead of the filled fields."""
    return writer.root_object['/AcroForm'].pop('/XFA', None) is not None
