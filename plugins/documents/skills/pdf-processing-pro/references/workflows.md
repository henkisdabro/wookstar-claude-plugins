# Batch and automation workflows

Replace `SKILL_DIR` in the commands with this skill's folder.

## Exit codes

The scripts share these codes, so a shell loop or CI step can branch on them:

| Code | Meaning |
|------|---------|
| 0 | Success |
| 1 | Input file not found |
| 2 | Invalid input (bad JSON, not a readable PDF, no form fields to fill or flatten) |
| 3 | Processing error (re-run with `--verbose` for a traceback) |
| 4 | Validation failed, or nothing found (no tables, no text) |

Two differences: `validate_pdf.py` reports a damaged PDF as 4, and `analyze_form.py` prints `{}` and exits 0 for a PDF without form fields.

Exit 4 from `extract_text.py` on a file means it needs OCR - run the ocr skill on it first.

## Process a folder

```bash
mkdir -p out
for pdf in invoices/*.pdf; do
  name=$(basename "$pdf" .pdf)
  uv run "SKILL_DIR/scripts/extract_tables.py" "$pdf" --output "out/$name.csv"
  case $? in
    0) ;;
    4) echo "NO TABLES: $pdf" ;;
    *) echo "FAILED: $pdf" ;;
  esac
done
```

Done when every input has an output file or a logged reason it has none.

## Report data pull

```bash
uv run "SKILL_DIR/scripts/extract_tables.py" report.pdf --format excel --output report.xlsx
uv run "SKILL_DIR/scripts/extract_text.py" report.pdf --preserve-formatting --output report.txt
```

## Assemble a document pack

```bash
uv run "SKILL_DIR/scripts/merge_pdfs.py" cover.pdf filled.pdf appendix.pdf --output pack.pdf
uv run "SKILL_DIR/scripts/validate_pdf.py" pack.pdf
```

When two files share a form-field name (filled copies of one template, say), `merge_pdfs.py` puts a prefix such as `copy2.` on the later file's fields and says so on stderr. The pages look the same.

For a form-filling pipeline, follow the steps in [forms.md](forms.md).
