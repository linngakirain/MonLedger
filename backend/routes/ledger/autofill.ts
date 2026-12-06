import type { Response } from 'express'
import { createWorker, type Worker } from 'tesseract.js'
import { z } from 'zod'
import type { AutofillPost } from '@monledger/shared/schema/index'
import { AutofillResultSchema } from '@monledger/shared/schema/index'
import { categoryForRemark } from '../../../shared/ledger/categoryRule.ts'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'
import { chatCompletions } from '#src/utils/genai/chatCompletions'
import { getUserGenaiCredentials } from '#src/utils/genai/userGenai'

const DraftSchema = z.object({
  amount: z.string(),
  direction: z.enum(['in', 'out']).optional(),
  category: z.string().optional(),
  ts: z.string().optional(),
  remark: z.string().optional(),
  walletId: z.coerce.number().int().positive().optional(),
})

let workerPromise: Promise<Worker> | null = null
let tail: Promise<void> = Promise.resolve()

function readText(image: string) {
  const run = tail.then(async () => {
    try {
      // English + Simplified + Traditional Chinese for HK/payment receipts
      workerPromise ??= createWorker(['eng', 'chi_sim', 'chi_tra'], 1, {
        workerBlobURL: false,
      })
      const worker = await workerPromise
      const result = await worker.recognize(`data:image/jpeg;base64,${image}`)
      return result.data.text
    } catch (error) {
      workerPromise = null
      throw error
    }
  })
  tail = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

function amountOf(value: string) {
  const match = value.replace(/,/g, '').match(/\d{1,8}(?:\.\d{1,2})?/)
  return match?.[0] ?? ''
}

function readDraft(text: string) {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) {
    return null
  }
  try {
    return DraftSchema.parse(JSON.parse(text.slice(start, end + 1)))
  } catch {
    return null
  }
}

async function propose(
  apiKey: string,
  model: Parameters<typeof chatCompletions>[0]['model'],
  receipt: string,
  now: string,
  expenseCategories: string[],
  incomeCategories: string[],
  wallets: { walletId: number; name: string }[],
  rules: { keyword: string; category: string }[],
) {
  const ruleLines =
    rules.length === 0
      ? 'none'
      : rules.map((rule) => `${rule.keyword}=>${rule.category}`).join('; ')
  const expenseLine =
    expenseCategories.length === 0 ? 'none' : expenseCategories.join(',')
  const incomeLine =
    incomeCategories.length === 0 ? 'none' : incomeCategories.join(',')

  const text = await chatCompletions({
    apiKey,
    model,
    temperature: 0,
    top_p: 1,
    max_tokens: 400,
    thinking: { type: 'disabled' },
    messages: [
      {
        role: 'system',
        content: [
          'You extract ledger transaction fields from payment or receipt OCR text.',
          'Reply with JSON only. Do not write markdown or a sentence.',
          'Required JSON keys: amount, direction, category, ts, remark.',
          'Optional JSON key: walletId.',
        ].join(' '),
      },
      {
        role: 'user',
        content: [
          'From the OCR receipt text below, extract fields for a ledger form.',
          'amount is the receipt total as digits, with up to 2 decimal places.',
          'direction is out for a purchase/expense and in for a refund or income.',
          'If the receipt text contains a keyword from the rules, category must be that rule’s category when it is on the matching Expense/Income list.',
          'If several keywords match, use the longest matching keyword.',
          'If no rule matches, category must be exactly one name from Expense when direction is out, or from Income when direction is in. Never invent a category.',
          'ts is YYYY-MM-DDTHH:mm from the receipt, or the given time when the receipt has none.',
          'remark is the merchant or payee name from the receipt, at most 80 characters, or empty.',
          'walletId is one of the wallet ids when the receipt names that wallet, otherwise omit it.',
          `Time: ${now}.`,
          `Rules: ${ruleLines}.`,
          `Expense: ${expenseLine}.`,
          `Income: ${incomeLine}.`,
          `Wallets: ${wallets.map((wallet) => `${wallet.walletId} ${wallet.name}`).join(', ') || 'none'}.`,
          `Receipt: ${receipt}`,
        ].join('\n'),
      },
    ],
  })
  if (text == null) {
    return null
  }
  return readDraft(text)
}

function emptyDraft(text: string, configured: boolean, message?: string) {
  return AutofillResultSchema.parse({
    text,
    configured,
    amount: null,
    direction: null,
    category: null,
    ts: null,
    remark: null,
    walletId: null,
    message,
  })
}

export async function autofillTransaction(
  req: ValidatedRequest<AutofillPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  const credentials = await getUserGenaiCredentials(
    req.app.locals.db,
    req.user.userId,
  )
  const configured = credentials != null
  const image = req.body.image.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'Use a photo of the receipt.' })
  }
  const bytes = Buffer.from(image, 'base64')
  if (
    bytes.length < 32 ||
    bytes.length > 1_500_000 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff
  ) {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'Use a photo of the receipt.' })
  }

  let receipt = ''
  try {
    receipt = (await readText(image)).replace(/\s+/g, ' ').trim()
  } catch {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'That receipt could not be read.' })
  }
  if (receipt.length < 2) {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'No text was found on the receipt.' })
  }

  if (!configured || credentials == null) {
    return res
      .status(StatusCode.OK)
      .json(
        emptyDraft(
          receipt,
          false,
          'Click your username to open user account settings and add an HKU API key for receipt autofill.',
        ),
      )
  }

  const userId = req.user.userId
  const [categoryRows, walletRows, ruleRows] = await Promise.all([
    req.app.locals.db.query(
      'SELECT name, kind FROM categories WHERE user_id = $1 ORDER BY name',
      [userId],
    ),
    req.app.locals.db.query(
      'SELECT wallet_id, name FROM wallets WHERE user_id = $1 ORDER BY wallet_id',
      [userId],
    ),
    req.app.locals.db.query(
      'SELECT keyword, category FROM category_rules WHERE user_id = $1',
      [userId],
    ),
  ])
  const categories = categoryRows.rows.map((row) => ({
    name: String(row.name),
    kind: row.kind === 'income' ? ('income' as const) : ('expense' as const),
  }))
  const expenseCategories = categories
    .filter((item) => item.kind === 'expense')
    .map((item) => item.name)
  const incomeCategories = categories
    .filter((item) => item.kind === 'income')
    .map((item) => item.name)
  const wallets = walletRows.rows.map((row) => ({
    walletId: Number(row.wallet_id),
    name: String(row.name),
  }))
  const rules = ruleRows.rows.map((row) => ({
    keyword: String(row.keyword),
    category: String(row.category),
  }))

  let draft: z.infer<typeof DraftSchema> | null
  try {
    draft = await propose(
      credentials.apiKey,
      credentials.model,
      receipt.slice(0, 4000),
      req.body.now,
      expenseCategories,
      incomeCategories,
      wallets,
      rules,
    )
  } catch {
    draft = null
  }
  if (draft == null) {
    return res
      .status(StatusCode.OK)
      .json(
        emptyDraft(
          receipt,
          true,
          'That receipt could not be read into the form.',
        ),
      )
  }

  const amount = amountOf(draft.amount)
  const remark = (draft.remark ?? '').trim().slice(0, 80)
  const matched =
    categoryForRemark(receipt, rules) ?? categoryForRemark(remark, rules)
  const proposed = (matched ?? (draft.category ?? '').trim()).slice(0, 40)
  let direction: 'in' | 'out' = draft.direction === 'in' ? 'in' : 'out'
  const hit = categories.find((item) => item.name === proposed)
  let category: string | null = null
  if (hit != null) {
    const fromKind: 'in' | 'out' = hit.kind === 'income' ? 'in' : 'out'
    if (draft.direction == null) {
      category = hit.name
      direction = fromKind
    } else if (fromKind === direction) {
      category = hit.name
    }
  }
  const ts = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(draft.ts ?? '')
    ? draft.ts
    : req.body.now
  const walletId = wallets.some((wallet) => wallet.walletId === draft.walletId)
    ? (draft.walletId ?? null)
    : null
  const parsed = AutofillResultSchema.safeParse({
    text: receipt,
    configured: true,
    amount: amount.length > 0 ? amount : null,
    direction,
    category,
    ts,
    remark,
    walletId,
  })
  if (!parsed.success || parsed.data.amount == null) {
    return res
      .status(StatusCode.OK)
      .json(emptyDraft(receipt, true, 'No amount was found on the receipt.'))
  }
  return res.status(StatusCode.OK).json(parsed.data)
}
