#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = [
#     "pypdf[crypto]>=7.4",
# ]
# ///
"""
Fill PDF form fields from a JSON data file.

Usage:
    uv run fill_form.py input.pdf data.json output.pdf [--validate] [--flatten]

data.json maps field names to values:
    {"full_name": "John Doe", "agree_to_terms": true, "country": "Canada"}

Booleans are converted to checkbox values ("/Yes" / "/Off"). A null leaves
the field as it is. All other values are written as strings.

Exit codes:
    0 - Success
    1 - File not found
    2 - Invalid input (bad JSON, not a PDF, no form fields)
    3 - Processing error
    4 - Validation failed (--validate only)
"""

import sys
import json
import logging
import argparse
from pathlib import Path
from typing import Any, Dict, List

try:
    from pypdf import PdfReader, PdfWriter
    from pypdf.errors import PdfReadError
    from pypdf.generic import ArrayObject, NameObject, TextStringObject
except ImportError:
    print(f"Error: pypdf not installed. Run this script with: uv run {__file__}", file=sys.stderr)
    sys.exit(3)

from analyze_form import describe_fields
from form_fields import choice_options, form_fields, remove_xfa, set_fields_readonly
from validate_form import validate

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


def load_data(data_path: Path) -> Dict[str, Any]:
    """Load and type-check the JSON data file."""
    with open(data_path, encoding='utf-8') as f:
        data = json.load(f)

    if not isinstance(data, dict):
        raise ValueError("data.json must contain a JSON object mapping field names to values")
    return data


def normalise_values(data: Dict[str, Any]) -> Dict[str, str]:
    """Convert JSON values to the strings pypdf expects."""
    normalised = {}
    for name, value in data.items():
        if isinstance(value, bool):
            normalised[name] = '/Yes' if value else '/Off'
        elif value is not None:
            normalised[name] = str(value)
    return normalised


def write_values(writer: PdfWriter, values: Dict[str, str]) -> List[str]:
    """Write each value to the fields with exactly that full name. Returns the names written."""
    by_key, targets, beyond_font = {}, [], []
    for number, (name, field) in enumerate(form_fields(writer)):
        if name not in values:
            continue
        # pypdf ignores a type held by the parent field, so copy it (and the flags) down.
        for attribute in ('/FT', '/Ff'):
            if attribute not in field and field.get_inherited(attribute) is not None:
                field[NameObject(attribute)] = field.get_inherited(attribute)

        # pypdf also matches on the last part of a name, so `name` would fill `spouse.name`
        # as well. A temporary mapping name (/TM) gives each field a key of its own.
        original = {key: field.raw_get(key) for key in ('/TM', '/Opt') if key in field}
        key = f'\0{number}'
        field[NameObject('/TM')] = TextStringObject(key)
        labels = {}
        if field.get('/FT') == '/Ch':
            # pypdf draws what it is given, so give it the labels and store the value after.
            labels = dict(choice_options(field))
            field[NameObject('/Opt')] = ArrayObject(TextStringObject(t) for t in labels.values())
        by_key[key] = labels.get(values[name], values[name])
        targets.append((name, field, original))
        if not _in_form_fonts(by_key[key]):
            beyond_font.append(name)

    # auto_regenerate asks the viewer to redraw the fields with a font of its own.
    writer.update_page_form_field_values(None, by_key, auto_regenerate=bool(beyond_font))
    if beyond_font:
        logger.warning(f"Letters outside the usual form fonts in: {', '.join(beyond_font)}. "
                       "A viewer that does not redraw fields shows them as '?' - check the page by eye")

    for name, field, original in targets:
        for key in ('/TM', '/Opt'):
            field.pop(key, None)
        for key, value in original.items():
            field[NameObject(key)] = value
        if field.get('/FT') == '/Ch':
            field[NameObject('/V')] = TextStringObject(values[name])
    return [name for name, _, _ in targets]


def _in_form_fonts(text: str) -> bool:
    """Whether Windows-1252, the usual encoding of form fonts, has every character."""
    try:
        text.encode('cp1252')
        return True
    except UnicodeEncodeError:
        return False


def fill_form(input_path: Path, data: Dict[str, Any], output_path: Path,
              flatten: bool = False) -> int:
    """Fill the form and write the result. Returns the number of fields written."""
    reader = PdfReader(str(input_path))

    if not form_fields(reader):
        raise ValueError(f"PDF has no form fields: {input_path}")

    writer = PdfWriter()
    writer.append(reader)

    values = normalise_values(data)
    written = set(write_values(writer, values))
    for name in values:
        if name not in written:
            logger.warning(f"Not written, no page has a field named {name}")

    if remove_xfa(writer):
        logger.warning("XFA data removed: the form also held an XFA copy without the new values")

    if flatten:
        set_fields_readonly(writer)

    with open(output_path, 'wb') as f:
        writer.write(f)

    return len(written)


def main() -> int:
    """Main entry point."""
    parser = argparse.ArgumentParser(
        description='Fill PDF form fields from a JSON data file',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='''
Examples:
  %(prog)s template.pdf data.json filled.pdf
  %(prog)s template.pdf data.json filled.pdf --validate
  %(prog)s template.pdf data.json filled.pdf --validate --flatten

Exit codes:
  0 - Success
  1 - File not found
  2 - Invalid input
  3 - Processing error
  4 - Validation failed
        '''
    )

    parser.add_argument('input', help='Input PDF form (template)')
    parser.add_argument('data', help='JSON file mapping field names to values')
    parser.add_argument('output', help='Output PDF file')
    parser.add_argument('--validate', action='store_true',
                        help='Validate data against the form fields before filling')
    parser.add_argument('--flatten', action='store_true',
                        help='Make all fields read-only after filling')
    parser.add_argument('--verbose', '-v', action='store_true', help='Verbose output')

    args = parser.parse_args()
    logger.setLevel(logging.DEBUG if args.verbose else logging.WARNING)

    input_path = Path(args.input)
    data_path = Path(args.data)

    try:
        for path in (input_path, data_path):
            if not path.is_file():
                logger.error(f"File not found: {path}")
                return 1

        data = load_data(data_path)

        if args.validate:
            errors = validate(data, describe_fields(PdfReader(str(input_path))))
            if errors:
                print("Validation errors:", file=sys.stderr)
                for error in errors:
                    print(f"  - {error}", file=sys.stderr)
                return 4

        count = fill_form(input_path, data, Path(args.output), flatten=args.flatten)
        print(json.dumps({
            'status': 'success',
            'fields_written': count,
            'output': str(args.output)
        }, indent=2))
        return 0

    except json.JSONDecodeError as e:
        logger.error(f"Invalid JSON in {data_path}: {e}")
        return 2

    except (ValueError, PdfReadError) as e:
        logger.error(f"Invalid input: {e}")
        return 2

    except Exception as e:
        logger.error(f"Error: {e}")
        if args.verbose:
            import traceback
            traceback.print_exc()
        return 3


if __name__ == '__main__':
    sys.exit(main())
