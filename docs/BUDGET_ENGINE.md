# Smart Salary Allocation Engine

Source: `apps/api/src/modules/budget/engine/budget-engine.ts` (pure function, version `1.0.0`). Tests: `budget-engine.spec.ts`.

The engine is deterministic: the same inputs always give the same budget. It does **not** apply 50/30/20 blindly — shares adapt to commitments, living situation, income stability, debt load, emergency-fund coverage, goals and stated preferences. AI never computes or changes these amounts.

## Inputs

- **Total income** for the month (take-home + additional income).
- **Commitments** active that month (monthly equivalent of weekly/quarterly/yearly amounts): `FIXED` obligations and `ESTIMATED` essentials.
- **Profile**: living situation, salary stability, employment status, food/entertainment/shopping levels, eats out often, transport mode.
- **Active goals** with remaining amount, monthly target, or required monthly pace from the target date.
- **Emergency fund**: amount saved in emergency-fund goals and the remaining target (if a goal exists).

## Steps

1. **Fixed commitments** are reserved exactly, grouped by category, marked *mandatory*.
2. **Essentials** (food, transport, utilities, mobile/internet): the user's estimate if given; otherwise a profile-based share of income (e.g. food 6% living with family, 12% shared, 14% independent; ×0.8/1/1.25 by food spending level; transport by mode 1.5%–10%). Skipped when a fixed commitment already covers the category. Marked *mandatory*.
3. **Deficit check** — if commitments + essentials exceed income: status `DEFICIT`, a critical warning with the exact shortfall, cuttable commitments (subscriptions/other) listed, and **no optional allocations**. The budget can't be approved until the user resolves it (lower amounts, or untick mandatory rows with a reason).
4. **Surplus distribution**, in priority order, each step limited to what remains, rounded *down* to ₹100:
   - **Emergency savings** toward ~6 months of essentials (9 if income varies): 30% of surplus when < 1 month is covered, 25% when < 3 months, 15% otherwise, +5 points for variable income. Skipped when the target is met.
   - **Goals** by priority, each at its monthly target / required pace, together capped at 25% of the surplus; warns if underfunded.
   - **Investments** (15% of surplus, 10% for students) only if affordable and liquid: skipped when EMIs exceed 40% of income; reduced to 5% (or skipped if the surplus is small) while the emergency fund covers < 1 month; dropped if below a typical ₹500 minimum SIP.
   - **Discretionary**: entertainment 4/7/10% and shopping 5/8/12% of surplus by stated level; dining out 6% when the user often eats out.
   - **Miscellaneous buffer**: 5% of surplus.
5. **Unallocated balance** = income − total; shown as a flexible balance with a reminder that unspent money is not savings until transferred.

## Warnings & status

`HIGH_EMI_BURDEN` (> 40% of income), `HIGH_HOUSING_COST` (> 40%), `COMMITMENTS_EXCEED_INCOME`, `ESSENTIALS_EXCEED_INCOME`, `GOALS_UNDERFUNDED`, `INVESTMENT_SKIPPED`, `EMERGENCY_FUND_COMPLETE`, `LOW_SAVINGS_RATE`, `UNALLOCATED_BALANCE`. Status is `HEALTHY`, `TIGHT` (surplus or savings rate < 10% of income), `DEFICIT` or `NO_INCOME`.

## Review & approval rules (`allocation-validator.ts`)

- Total of selected allocations must not exceed income (`OVER_ALLOCATED`).
- A mandatory allocation may be unticked only with an exclusion reason (`MANDATORY_UNRESOLVED`); it can never be deleted.
- Warnings (non-blocking): commitment budgeted below its committed amount, zero amounts, duplicate names.
- Approval re-checks the latest income; if it changed, the draft is refreshed and the user re-approves.
- Approved versions are immutable; changes create a revision (new version) and the previous approval becomes `SUPERSEDED`.

## Example (engine output)

Take-home ₹33,000, hostel fees ₹5,000, family support ₹2,000, electricity ₹1,000; hostel living, public transport, stable salary, moderate preferences:

| Allocation | Amount | |
|---|---:|---|
| Rent / Hostel | ₹5,000 | mandatory |
| Family Support | ₹2,000 | mandatory |
| Bills & Utilities | ₹1,000 | mandatory |
| Food & Groceries | ₹1,300 | essential (mess included with hostel) |
| Transportation | ₹1,300 | essential |
| Mobile & Internet | ₹400 | essential |
| Emergency Savings | ₹6,600 | |
| Investment Contribution | ₹1,100 | small start while emergency fund is built |
| Entertainment | ₹1,500 | |
| Shopping & Personal | ₹1,700 | |
| Other Expenses | ₹1,100 | buffer |
| **Unallocated** | **₹10,000** | flexible balance |
