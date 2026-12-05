"""Pure synthetic planner tests, with no database or credentials."""
import importlib.util
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("reconcile",Path(__file__).resolve().parents[1]/"scripts"/"crm-legacy-proposal-reconcile.py")
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

def row(i,deal="d",number="PROP-2026-0001",version=1,status="draft",eligible=True):
    return dict(id=str(i),deal_id=deal,number=number,version=version,status=status,eligible=eligible,
                created_at=f"2026-01-{i:02d}",row_hash=f"row{i}",invariant_hash=f"inv{i}")

class PlannerTest(unittest.TestCase):
    def plan(self,rows):
        return m.make_plan(rows,{"host":"isolated","database":"test","port":"5432"},"org","actor")
    def test_preserve_issued_and_assign_above_existing_max(self):
        rows=[row(1,status="sent",eligible=False),row(2),row(3,number="PROP-2026-0030",version=9),row(4,deal="other",number="PROP-2026-0001",version=2)]
        plan=self.plan(rows)
        self.assertEqual(m.summary(plan)["drafts"],2)
        self.assertEqual(m.summary(plan)["new_numbers"],2)
        self.assertEqual(m.summary(plan)["new_versions"],1)
        self.assertEqual(plan["changes"][0]["id"],"2")
        self.assertEqual(plan["changes"][0]["new_number"],"PROP-2026-0031")
        self.assertEqual(plan["changes"][0]["new_version"],10)
        self.assertEqual(plan["changes"][1]["new_number"],"PROP-2026-0032")
        self.assertEqual(plan["changes"][1]["new_version"],2)
        self.assertEqual(plan,self.plan(list(reversed(rows))))
    def test_history_protected(self):
        with self.assertRaisesRegex(ValueError,"DRAFT_HISTORY_PROTECTED"):
            self.plan([row(1),row(2,eligible=False)])
        with self.assertRaisesRegex(ValueError,"MULTIPLE_ISSUED_RECORDS"):
            self.plan([row(1,status="sent"),row(2,status="viewed")])
    def test_different_year_and_overflow(self):
        plan=self.plan([row(1,number="PROP-2025-0040"),row(2,number="PROP-2025-0040")])
        self.assertEqual(plan["changes"][0]["new_number"],"PROP-2025-0041")
        with self.assertRaisesRegex(ValueError,"NUMBER_OVERFLOW"):
            self.plan([row(1,number="PROP-2026-999999999999"),row(2,number="PROP-2026-999999999999")])
    def test_reject_noncanonical(self):
        with self.assertRaisesRegex(ValueError,"NONCANONICAL_DUPLICATE_NUMBER"):
            self.plan([row(1,number="legacy"),row(2,number="legacy")])
    def test_detect_drift_and_reversal(self):
        rows=[row(1),row(2)]
        plan=self.plan(rows)
        c=plan["changes"][0]
        after=[rows[0],dict(rows[1],number=c["new_number"],version=c["new_version"],row_hash="after")]
        self.assertEqual(m.verify_mapping(rows,after,plan["changes"]),[0,0])
        reversed_rows=[after[0],dict(after[1],number=c["old_number"],version=c["old_version"],row_hash="rolledback")]
        self.assertEqual(m.verify_mapping(after,reversed_rows,plan["changes"],reverse=True),[1,1])
        with self.assertRaisesRegex(ValueError,"NON_IDENTIFIER_DATA_CHANGED"):
            m.verify_mapping(rows,[rows[0],dict(after[1],invariant_hash="changed")],plan["changes"])
        with self.assertRaisesRegex(ValueError,"UNRELATED_ROW_CHANGED"):
            m.verify_mapping(rows,[dict(rows[0],row_hash="changed"),after[1]],plan["changes"])

if __name__=="__main__":
    unittest.main()
