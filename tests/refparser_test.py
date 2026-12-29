import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src/refparser"))
import route  # noqa: E402


def read(models):
    return route.read("ROUTE r {\n  PRIORITY 1\n\n  MODEL " + models + "\n\n}\n")


class ReferenceReader(unittest.TestCase):
    def test_settings(self):
        self.assertEqual(
            read('"m" (reasoning = false, effort = "high", reasoning_description = "a, b", weight = 0.5, rung = 2), "n"'),
            [{"model": "m", "reasoning": False, "effort": "high", "reasoningDescription": "a, b", "weight": 0.5, "rung": 2}, {"model": "n"}])

    def test_escapes_follow_go(self):
        for literal, value in ((r"\x41", "A"), ("\\u00" + "e9", chr(0xE9)), (r"\101", "A"), (r"a\\nb", r"a\nb"), (r"\q", r"\q"), (r"\ud800", r"\ud800"), ("a\nb", "a\nb"), (r"\x8", r"\x8")):
            self.assertEqual(read(f'"m" (mode = "{literal}")')[0]["mode"], value, literal)

    def test_braces_and_marks_in_strings_are_text(self):
        self.assertEqual(read('"m" (mode = "}{#(,")'), [{"model": "m", "mode": "}{#(,"}])

    def test_refused(self):
        for models in ('"m" (mode = "a"b")', '"m" (mode = "a', '"m" (weight = 1e-7)', '"m" (rung = )', '"m" ,'):
            self.assertIsNone(read(models), models)

    def test_unknown_settings_are_ignored_as_in_go(self):
        self.assertEqual(read('"m" (reasoning_family = "qwen3", rung = 1.5)'), [{"model": "m"}])


if __name__ == "__main__":
    unittest.main()
