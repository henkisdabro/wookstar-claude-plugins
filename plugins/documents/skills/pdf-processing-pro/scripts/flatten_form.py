#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.10"
# dependencies = [
#     "pypdf[crypto]>=7.4",
# ]
# ///
"""
Flatten a filled PDF form by making all fields read-only.

Usage:
    uv run flatten_form.py filled.pdf final.pdf

Filled values remain visible but fields can no longer be edited in
PDF viewers.

Exit codes:
    0 - Success
    1 - File not found
    2 - Invalid input (no form fields)
    3 - Processing error
"""

import sys
import json
import logging
import argparse
from pathlib import Path

try:
    from pypdf import PdfReader, PdfWriter
    from pypdf.errors import PdfReadError
except ImportError:
    print(f"Error: pypdf not installed. Run this script with: uv run {__file__}", file=sys.stderr)
    sys.exit(3)

from form_fields import form_fields, remove_xfa, set_fields_readonly

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


def flatten(input_path: Path, output_path: Path) -> int:
    """Make every field read-only. Returns the field count."""
    reader = PdfReader(str(input_path))

    if not form_fields(reader):
        raise ValueError(f"PDF has no form fields: {input_path}")

    writer = PdfWriter()
    writer.append(reader)

    if remove_xfa(writer):
        logger.warning("XFA data removed: viewers that use it would show fields that can be edited")
    count = set_fields_readonly(writer)

    with open(output_path, 'wb') as f:
        writer.write(f)

    return count


def main() -> int:
    """Main entry point."""
    parser = argparse.ArgumentParser(
        description='Flatten a filled PDF form (make fields read-only)',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog='''
Examples:
  %(prog)s filled.pdf final.pdf

Exit codes:
  0 - Success
  1 - File not found
  2 - Invalid input
  3 - Processing error
        '''
    )

    parser.add_argument('input', help='Filled PDF form')
    parser.add_argument('output', help='Output PDF file')
    parser.add_argument('--verbose', '-v', action='store_true', help='Verbose output')

    args = parser.parse_args()
    logger.setLevel(logging.DEBUG if args.verbose else logging.WARNING)

    input_path = Path(args.input)

    try:
        if not input_path.is_file():
            logger.error(f"File not found: {input_path}")
            return 1

        count = flatten(input_path, Path(args.output))
        print(json.dumps({
            'status': 'success',
            'fields_flattened': count,
            'output': args.output
        }, indent=2))
        return 0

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
