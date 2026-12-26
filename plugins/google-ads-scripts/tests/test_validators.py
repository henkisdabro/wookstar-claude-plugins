"""Run: python3 -m unittest discover plugins/google-ads-scripts/tests"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "skills/google-ads-scripts/scripts"))
sys.dont_write_bytecode = True

from validators import GoogleAdsValidators, currency_to_micros  # noqa: E402


class CurrencyToMicros(unittest.TestCase):
    def test_every_cent_amount_is_a_whole_number_of_cents_in_micros(self):
        for cents in range(1, 10_001):
            self.assertEqual(currency_to_micros(cents / 100), cents * 10_000)

    def test_a_bid_equal_to_the_maximum_is_accepted(self):
        self.assertEqual(
            GoogleAdsValidators.is_cpc_bid_micros_valid(4_100_000, max_bid=4.1), (True, None)
        )


if __name__ == "__main__":
    unittest.main()
