# PDF forms

Replace `SKILL_DIR` in the commands with this skill's folder. The scripts handle AcroForm PDFs through pypdf. XFA forms (common in older government PDFs) come in two kinds:

- **XFA only** - not supported; `analyze_form.py` returns no fields.
- **AcroForm with an XFA copy** - fills like any other form. `fill_form.py` and `flatten_form.py` remove the XFA copy, which would still hold the old answers, and say so on stderr.

## Fill a form

```bash
# 1. Read the fields - names, types, required flag, options, max_length
uv run "SKILL_DIR/scripts/analyze_form.py" template.pdf --output schema.json

# 2. Write data.json keyed by the exact field names from schema.json

# 3. Check the data against the schema (exit 4 lists every problem)
uv run "SKILL_DIR/scripts/validate_form.py" data.json schema.json

# 4. Fill; --validate repeats step 3's check on the form itself, --flatten locks the fields
uv run "SKILL_DIR/scripts/fill_form.py" template.pdf data.json filled.pdf --validate --flatten

# 5. Confirm the output is a valid PDF with the expected field count
uv run "SKILL_DIR/scripts/validate_pdf.py" filled.pdf
```

Done when step 3 exits 0, you have dealt with any warning from step 4, and step 5 reports `"valid": true`.

`flatten_form.py` does step 4's `--flatten` on its own, for a PDF that is already filled.

## Field values in data.json

Use each field's full name (`spouse.name`, not `name`). A `null` leaves the field as it is.

`analyze_form.py` reports one of four `type` values:

| type | What to put in data.json |
|------|--------------------------|
| `text` | A string. Respect `max_length` when present. Multi-line fields take `\n`. |
| `button` | Checkbox: `true` / `false` (the script writes `/Yes` / `/Off`). Radio group: the option's export name, e.g. `"/email"`. |
| `choice` | One of the strings in `options` exactly - the value the form stores, which can differ from the label on the page (`US` for "United States"). With `accepts_other_text`, any string. |
| `signature` | Leave out - these need a signing tool, not a fill. |

Some checkboxes use an "on" value other than `/Yes` (often `/On` or `/1`). If a checkbox stays unticked after filling, read its export value with the snippet below and pass that string instead of `true`.

## Inspect fields directly

When `analyze_form.py` output is not enough, for example to find a checkbox's export value or which page a field sits on:

```python
from pypdf import PdfReader

reader = PdfReader("form.pdf")
for page_num, page in enumerate(reader.pages, 1):
    for annot in page.get("/Annots", []) or []:
        field = annot.get_object()
        if field.get("/Subtype") == "/Widget":
            states = list(field.get("/AP", {}).get("/N", {}).keys())
            print(page_num, field.get("/T"), field.get("/FT"), states)
```

Save it as `list_fields.py` (not `inspect.py`, which would hide a Python module pypdf needs) and run `uv run --with 'pypdf[crypto]' python list_fields.py`.

## Batch fill

One template, one data file per submission:

```bash
mkdir -p completed
for data in submissions/*.json; do
  uv run "SKILL_DIR/scripts/fill_form.py" template.pdf "$data" "completed/$(basename "$data" .json).pdf" --validate \
    || echo "FAILED: $data (exit $?)"
done
```

Done when no `FAILED` lines print, or each failure is explained by a validation error the script listed.

## When fields do not fill

1. Field names are case-sensitive and must match `schema.json` exactly - `validate_form.py` reports unknown names, and `fill_form.py` warns about each one it could not write.
2. Checkbox or radio values do not match the field's export value - inspect as above.
3. The PDF is encrypted - `validate_pdf.py` reports `"encrypted": true`; decrypt it first.
4. The values are set but invisible in some viewers - the template lacks appearance streams. Open it in a different viewer, or regenerate the template from its source.
5. Some letters show as `?` - the form's font lacks them (Polish, Greek, Japanese and so on). `fill_form.py` warns and asks the viewer to redraw the field; viewers that ignore the request still show `?`, so look at the page.
6. No fields at all - the form is XFA only or the "form" is just printed lines. Fall back to overlaying text on the page.
