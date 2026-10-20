import type { Response } from 'express'
import { createWorker, type Worker } from 'tesseract.js'
import { z } from 'zod'
import type { AutofillPost } from '@monledger/shared/schema/index'
import { AutofillResultSchema } from '@monledger/shared/schema/index'
import { categoryForRemark } from '../../../shared/ledger/categoryRule.ts'
import { StatusCode } from '@monledger/shared/types/statusCode'
import { env } from '#src/env'
import { reject } from '#src/middlewares/reject'
import type { ValidatedRequest } from '#src/types/ValidatedRequest'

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
      workerPromise ??= createWorker('eng', 1, { workerBlobURL: false })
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
  receipt: string,
  now: string,
  categories: string[],
  wallets: { walletId: number; name: string }[],
  rules: { keyword: string; category: string }[],
) {
  const ruleLines =
    rules.length === 0
      ? 'none'
      : rules.map((rule) => `${rule.keyword} => ${rule.category}`).join('; ')
  const response = await fetch(env.GENAI_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Ocp-Apim-Subscription-Key': env.GENAI_SUBSCRIPTION_KEY ?? '',
    },
    body: JSON.stringify({
      inferenceConfig: { maxTokens: 180, temperature: 0 },
      messages: [
        {
          role: 'user',
          content: [
            {
              text: [
                'Reply with JSON only. Do not write a sentence.',
                'amount is the receipt total as digits, with up to 2 decimal places.',
                'direction is out for a purchase and in for a refund or income.',
                'If the receipt text contains a keyword from the rules, category must be that rule’s category.',
                'If several keywords match, use the longest matching keyword.',
                'If no rule matches, category is one of the category names when one fits, otherwise a new name of at most 40 characters.',
                'ts is YYYY-MM-DDTHH:mm from the receipt, or the given time when the receipt has none.',
                'remark is the merchant name from the receipt, at most 80 characters, or empty.',
                'walletId is one of the wallet ids when the receipt names that wallet, otherwise omit it.',
                `Time: ${now}.`,
                `Rules: ${ruleLines}.`,
                `Categories: ${categories.join(', ') || 'none'}.`,
                `Wallets: ${wallets.map((wallet) => `${wallet.walletId} ${wallet.name}`).join(', ') || 'none'}.`,
                `Receipt: ${receipt}`,
              ].join('\n'),
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) {
    return null
  }
  const body = (await response.json()) as {
    output?: { message?: { content?: { text?: string }[] } }
  }
  const text = body.output?.message?.content
    ?.map((part) => part.text ?? '')
    .join('')
  if (text == null || text.length === 0) {
    return null
  }
  return readDraft(text)
}

export async function autofillTransaction(
  req: ValidatedRequest<AutofillPost>,
  res: Response,
) {
  if (req.user == null) {
    return reject(res)
  }
  if (env.GENAI_SUBSCRIPTION_KEY == null) {
    return res
      .status(StatusCode.ServiceUnavailable)
      .json({ message: 'The assistant is not configured.' })
  }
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

  const userId = req.user.userId
  const [categoryRows, walletRows, ruleRows] = await Promise.all([
    req.app.locals.db.query(
      'SELECT name FROM categories WHERE user_id = $1 ORDER BY name',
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
  const categories = categoryRows.rows.map((row) => String(row.name))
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
      receipt.slice(0, 4000),
      req.body.now,
      categories,
      wallets,
      rules,
    )
  } catch {
    draft = null
  }
  if (draft == null) {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'That receipt could not be read into the form.' })
  }

  const amount = amountOf(draft.amount)
  const remark = (draft.remark ?? '').trim().slice(0, 80)
  const matched =
    categoryForRemark(receipt, rules) ?? categoryForRemark(remark, rules)
  const category = (matched ?? (draft.category ?? '').trim()).slice(0, 40)
  const ts = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(draft.ts ?? '')
    ? draft.ts
    : req.body.now
  const walletId = wallets.some((wallet) => wallet.walletId === draft.walletId)
    ? (draft.walletId ?? null)
    : null
  const parsed = AutofillResultSchema.safeParse({
    amount,
    direction: draft.direction === 'in' ? 'in' : 'out',
    category: category.length > 0 ? category : 'Uncategorised',
    ts,
    remark,
    walletId,
  })
  if (!parsed.success) {
    return res
      .status(StatusCode.BadRequest)
      .json({ message: 'No amount was found on the receipt.' })
  }
  return res.status(StatusCode.OK).json(parsed.data)
}
