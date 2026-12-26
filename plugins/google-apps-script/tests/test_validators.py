"""Run: python3 -m unittest discover plugins/google-apps-script/tests"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "skills/google-apps-script/scripts"))
sys.dont_write_bytecode = True

from validators import GoogleAppsScriptValidators as Validators  # noqa: E402


class A1Notation(unittest.TestCase):
    def test_accepts_google_s_documented_forms(self):
        for notation in ("A1", "A1:B10", "A2:D", "A:A", "1:2", "Sheet1!A1", "'My Sheet'!A1:C5",
                         "'Jon's_Data'!A1:D5", "'Jon''s_Data'!A1:D5"):
            self.assertEqual(Validators.is_valid_a1_notation(notation), (True, None), notation)

    def test_refuses_what_is_not_a_range(self):
        for notation in ("A0", "A1:B0", "0:1", "My Sheet!A1", "''!A1", "A1:"):
            self.assertFalse(Validators.is_valid_a1_notation(notation)[0], notation)

    def test_parsing_gives_the_sheet_s_own_name(self):
        for notation in ("'Jon's_Data'!A1:D5", "'Jon''s_Data'!A1:D5"):
            self.assertEqual(
                Validators.parse_a1_notation(notation),
                {"sheet": "Jon's_Data", "start_cell": "A1", "end_cell": "D5", "is_range": True},
            )


class SpreadsheetOperation(unittest.TestCase):
    def errors(self, values):
        return Validators.validate_spreadsheet_operation({"values": values}).errors

    def test_names_each_row_that_is_not_a_list(self):
        self.assertEqual(self.errors([1, 2]), ["Row 0 must be a list", "Row 1 must be a list"])
        self.assertEqual(self.errors([[1], 2]), ["Row 1 must be a list"])

    def test_checks_the_size_of_well_formed_rows(self):
        self.assertEqual(self.errors([[1, 2], [3]]), [])
        self.assertEqual(self.errors([[None] * 18_279]), ["Columns must be 1-18278 (got 18279)"])


if __name__ == "__main__":
    unittest.main()
