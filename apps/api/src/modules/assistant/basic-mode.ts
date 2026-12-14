import { formatINR } from '../../common/utils/money';
/**
 * "Basic mode" for Walletwise AI, used when no AI provider is configured or the provider fails.
 * It recognises common questions with simple patterns, calls the SAME backend tools the AI uses,
 * and phrases the real results with templates. Responses are always labelled as basic mode.
 */
import { AssistantToolsService, ToolContext } from './assistant-tools.service';

type ToolResult = Record<string, unknown>;

export interface BasicAnswer {
  content: string;
  toolsUsed: string[];
}

const GLOSSARY: Record<string, string> = {
  'emergency fund':
    'An emergency fund is money kept aside, easy to access, for surprises like a job loss or medical bill. A common guide is 3–6 months of essential expenses (more if your income varies).',
  sip: 'A SIP (Systematic Investment Plan) invests a fixed amount in a mutual fund every month. It builds the habit of investing regularly; returns depend on the market and are not guaranteed.',
  emi: 'An EMI (Equated Monthly Instalment) is the fixed monthly payment on a loan, covering both interest and principal.',
  'mutual fund': 'A mutual fund pools money from many investors and invests it in shares, bonds or both, managed by professionals. Values go up and down; returns are not guaranteed.',
  ppf: 'PPF (Public Provident Fund) is a government-backed long-term savings scheme in India with a 15-year lock-in and tax benefits. The rate is set by the government each quarter.',
  'fixed deposit': 'A fixed deposit (FD) locks money with a bank for a fixed period at a fixed interest rate. Breaking it early usually means a penalty.',
  inflation: 'Inflation is the general rise in prices over time. It means the same rupee buys a little less each year, which is why idle cash slowly loses value.',
  '50/30/20': 'The 50/30/20 rule splits income into 50% needs, 30% wants and 20% savings. Walletwise does not apply it blindly — it starts from your real commitments and goals.',
  budget: 'A budget is a plan for where each rupee of your income should go before you spend it — commitments, essentials, savings and spending money.',
  'take-home': 'Take-home (net) salary is what reaches your bank account after deductions like PF, TDS (income tax) and professional tax.',
  'gross salary': 'Gross salary is your total pay before deductions such as PF, income tax (TDS) and professional tax.',
};

function amountIn(text: string): number | null {
  const m = /(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakh|lac|l)?\b/i.exec(text);
  if (!m) return null;
  let value = Number(m[1].replace(/,/g, ''));
  const unit = m[2]?.toLowerCase();
  if (unit === 'k' || unit === 'thousand') value *= 1000;
  if (unit === 'lakh' || unit === 'lac' || unit === 'l') value *= 100000;
  return Number.isFinite(value) && value > 0 ? value : null;
}

const CATEGORY_WORDS = ['food', 'grocer', 'transport', 'travel', 'rent', 'shopping', 'entertainment', 'dining', 'bills', 'utilities', 'emi', 'family', 'health', 'education', 'subscription', 'mobile', 'gifts', 'other'];

function categoryIn(text: string): string | undefined {
  const t = text.toLowerCase();
  const hit = CATEGORY_WORDS.find((w) => t.includes(w));
  return hit === 'grocer' ? 'food' : hit;
}

export async function answerInBasicMode(message: string, tools: AssistantToolsService, ctx: ToolContext): Promise<BasicAnswer> {
  const text = message.toLowerCase();
  const used: string[] = [];
  const run = async (name: string, args: Record<string, unknown> = {}) => {
    used.push(name);
    return (await tools.execute(name, args, ctx)) as ToolResult;
  };

  // Glossary / explanations
  if (/\b(what is|what's|explain|meaning of|define)\b/.test(text)) {
    const term = Object.keys(GLOSSARY).find((k) => text.includes(k));
    if (term) return { content: GLOSSARY[term], toolsUsed: [] };
  }

  // Affordability
  if (/\b(afford|can i (spend|buy|get)|is it ok to (spend|buy))\b/.test(text)) {
    const amount = amountIn(text);
    if (!amount) return { content: 'Tell me the amount, for example: “Can I afford to spend ₹3,000 on shopping this month?”', toolsUsed: [] };
    const r = await run('calculate_purchase_affordability', { amount, category: categoryIn(text) });
    if (r.available === false) return { content: String(r.message), toolsUsed: used };
    const lead: Record<string, string> = {
      affordable_within_category_budget: 'Yes, it fits your budget.',
      affordable_using_unallocated_balance: 'Yes, but only by using your unallocated balance.',
      exceeds_budget_but_cash_available: 'Not within your plan.',
      probably_affordable_no_budget: 'Probably, but you have no approved budget to check against.',
      not_affordable: 'No, it doesn’t fit this month.',
    };
    const plan = r.savingsPlan as { months: number; perMonth: string }[] | null;
    const saveUp = plan?.length
      ? `\nTo buy it without breaking your plan, save ${plan.map((p) => `${p.perMonth} a month for ${p.months} months`).join(' or ')}. You can set that up as a savings goal.`
      : '';
    return { content: `${lead[String(r.verdict)] ?? ''} ${r.explanation}\n_How this was worked out: ${r.calculation}._${saveUp}`.trim(), toolsUsed: used };
  }

  // Simulations: save X every month / increase savings by X
  if (/\b(save|saving|savings)\b/.test(text) && /\b(every month|per month|a month|monthly|increase|more)\b/.test(text) && amountIn(text)) {
    const amount = amountIn(text)!;
    const r = await run('simulate_monthly_savings', { extraMonthlySavings: amount });
    if (r.available === false) return { content: String(r.message), toolsUsed: used };
    const before = r.before as ToolResult;
    const after = r.after as ToolResult;
    const insights = (r.insights as string[]).join(' ');
    return {
      content: `Saving an extra ${formatINR(amount, ctx.currency)} a month would change your unallocated balance from ${before.remaining} to ${after.remaining} (savings ${before.savings} → ${after.savings}). ${insights}${
        String(after.remaining).startsWith('-') ? ' To make room, reduce discretionary categories like shopping or entertainment.' : ''
      } (Simulation only — nothing was changed.)`,
      toolsUsed: used,
    };
  }

  // Compare months
  if (/\b(compare|vs|versus|last month|previous month)\b/.test(text)) {
    const r = await run('compare_monthly_spending');
    const spending = r.spending as ToolResult;
    const changes = (r.categories as ToolResult[])
      .filter((c) => /[1-9]/.test(String(c.change))) // skip categories that didn't change
      .slice(0, 5)
      .map((c) => `• ${c.category}: ${c.change}`)
      .join('\n');
    return {
      content: `Spending in ${r.monthA}: ${spending[String(r.monthA)]}; in ${r.monthB}: ${spending[String(r.monthB)]} (${spending.change}).${changes ? `\nBiggest category changes:\n${changes}` : ''}${r.note ? `\n${r.note}` : ''}`,
      toolsUsed: used,
    };
  }

  // Overspending
  if (/\b(overspend|overspending|over budget|exceed|too much)\b/.test(text)) {
    const r = await run('get_category_spending');
    if (r.budgetStatus !== 'approved') return { content: `You don't have an approved budget for ${r.month}, so I can't tell what's over budget yet.`, toolsUsed: used };
    const over = r.overBudget as string[];
    return {
      content: over.length
        ? `In ${r.month} you're over budget in: ${over.join(', ')}.`
        : `You're not over budget in any category in ${r.month}. Spent so far: ${r.totalSpent} of ${r.totalPlanned} planned.`,
      toolsUsed: used,
    };
  }

  // Emergency fund guidance
  if (/\bemergenc/.test(text)) {
    const r = await run('get_savings_progress');
    const guide = r.emergencyFundGuide as ToolResult | null;
    const goal = (r.goals as ToolResult[]).find((g) => String(g.type).includes('emergency'));
    return {
      content: `${GLOSSARY['emergency fund']}${guide ? ` Based on your approved budget, a target of about ${guide.suggestedTarget} makes sense.` : ''}${
        goal ? ` Your emergency fund goal has ${goal.saved} of ${goal.target} (${goal.progressPercent}%).` : ' You have no emergency fund goal yet — you can create one under Goals.'
      }`,
      toolsUsed: used,
    };
  }

  // Spending on a category
  const cat = categoryIn(text);
  if (cat && /\b(spen[dt]|spending|expense|cost)\b/.test(text)) {
    const r = await run('get_category_spending', { category: cat });
    const rows = r.categories as ToolResult[];
    if (!rows.length) return { content: String(r.note ?? `No ${cat} spending recorded in ${r.month}.`), toolsUsed: used };
    return {
      content: rows
        .map((c) => `${c.category}: spent ${c.spent} in ${r.month}${/[1-9]/.test(String(c.planned)) ? ` of ${c.planned} planned (${c.remaining} left)` : ' (no budget set)'} across ${c.transactions} transaction(s).`)
        .join('\n'),
      toolsUsed: used,
    };
  }

  // Remaining / left
  if (/\b(left|remaining|remain|balance|how much (money )?(do )?i have)\b/.test(text)) {
    const r = await run('get_remaining_budget');
    if (!r.incomeRecorded) return { content: `No income is recorded for ${r.month} yet. Add your salary first.`, toolsUsed: used };
    return {
      content:
        r.budgetStatus === 'approved'
          ? `For ${r.month}: ${r.remainingExpenseBudget} of your ${r.plannedExpenses} expense budget is left (spent ${r.spentSoFar}). Money left in your account after recorded expenses, savings and investments: ${r.leftInAccount}. Budget health: ${r.health}.`
          : `You have no approved budget for ${r.month}. Income ${r.income}, spent ${r.spentSoFar}, left in account ${r.leftInAccount}.`,
      toolsUsed: used,
    };
  }

  // Following budget / health
  if (/\b(following|on track|health|how am i doing|doing)\b/.test(text)) {
    const r = await run('get_remaining_budget');
    return { content: `Budget health for ${r.month}: ${r.health}. ${(r.healthReasons as string[]).join(' ')}`, toolsUsed: used };
  }

  // Unusual / insights
  if (/\b(unusual|insight|pattern|spike)\b/.test(text)) {
    const r = await run('get_spending_insights');
    const unusual = r.unusualSpending as ToolResult[];
    return {
      content: unusual.length
        ? `Unusual this month: ${unusual.map((u) => `${u.category} ${u.thisMonth} vs ${u.threeMonthAverage} average (+${u.increasePercent}%)`).join('; ')}.`
        : r.historyAvailable
          ? `Nothing unusual in ${r.month} compared with your previous 3 months.`
          : 'There isn’t enough history yet to spot unusual spending — check back after a couple of months.',
      toolsUsed: used,
    };
  }

  // Net worth
  if (/\b(net ?worth|assets?|liabilit|what i own|what i owe|debts?|loans? left)\b/.test(text)) {
    const r = await run('get_net_worth');
    if (!r.available) return { content: String(r.message), toolsUsed: used };
    const change = r.changeSinceLastMonth as ToolResult | null;
    return {
      content:
        `Your net worth is ${r.netWorth}: ${r.calculation}.` +
        (change ? ` That's ${String(change.amount).startsWith('-') ? 'down' : 'up'} ${String(change.amount).replace('-', '')} since ${change.since}.` : '') +
        `\n_These are your own estimates from the Net worth page, not figures checked with a bank._`,
      toolsUsed: used,
    };
  }

  // Income
  if (/\b(income|salary|earn)\b/.test(text)) {
    const r = await run('get_monthly_income');
    return {
      content: r.available ? `Your total income for ${r.month} is ${r.totalIncome} (take-home ${r.takeHome} + additional ${r.additionalIncome}).` : String(r.message),
      toolsUsed: used,
    };
  }

  // Recent transactions
  if (/\b(recent|transactions|latest|last \d* ?expenses)\b/.test(text)) {
    const r = await run('get_recent_transactions', { limit: 5 });
    const list = (r.transactions as ToolResult[]).map((t) => `• ${t.date} — ${t.amount} ${t.category}${t.description ? ` (${t.description})` : ''}`);
    return { content: list.length ? `Your latest expenses:\n${list.join('\n')}` : 'No expenses recorded yet.', toolsUsed: used };
  }

  // Goals
  if (/\b(goal|goals|saving|savings)\b/.test(text)) {
    const r = await run('get_savings_progress');
    const goals = r.goals as ToolResult[];
    const month = r.thisMonth as ToolResult;
    return {
      content: `${goals.length ? goals.map((g) => `• ${g.name}: ${g.saved} of ${g.target} (${g.progressPercent}%)`).join('\n') : 'You have no active goals.'}\nThis month: saved ${month.actualSavings} of ${month.plannedSavings} planned; invested ${month.actualInvestments} of ${month.plannedInvestments} planned.`,
      toolsUsed: used,
    };
  }

  // Budget
  if (/\bbudget\b/.test(text)) {
    const r = await run('get_approved_budget');
    if (!r.available) return { content: String(r.message), toolsUsed: used };
    const list = (r.allocations as ToolResult[]).map((a) => `• ${a.category}: ${a.amount}`).join('\n');
    return { content: `Your ${r.month} budget is ${r.status}. Income ${r.totalIncome}, allocated ${r.totalAllocated}, unallocated ${r.unallocated}.\n${list}`, toolsUsed: used };
  }

  return {
    content:
      'In basic mode I can answer questions like:\n• How much money do I have left?\n• Can I afford ₹3,000 on shopping?\n• How much did I spend on food this month?\n• Which category am I overspending on?\n• Compare this month with last month.\n• How can I save ₹5,000 every month?\n• What is an emergency fund?',
    toolsUsed: [],
  };
}
