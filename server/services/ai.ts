// AI Service for PayPilot
// Supports OpenAI-compatible APIs

import OpenAI from 'openai'

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL, // Optional: for compatible APIs
})

const DEFAULT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini'
const MAX_TOKENS = parseInt(process.env.OPENAI_MAX_TOKENS || '2000')

export interface AIResult {
  text: string
  tokensUsed?: number
  model: string
}

export async function generateReminderEmail(prompt: string, tone: string): Promise<AIResult> {
  const systemPrompt = `You are an expert at writing professional payment reminder emails for businesses.
Write clear, respectful, and effective reminder emails that get results without damaging client relationships.
Use the specified tone: ${tone}.
Always use placeholders for dynamic content: {{clientName}}, {{invoiceNumber}}, {{amount}}, {{dueDate}}, {{daysOverdue}}, {{businessName}}, {{paymentInstructions}}.
Never threaten legal action unless explicitly requested for FINAL_NOTICE tone on significantly overdue invoices.
Never invent consequences or make claims not supported by the input.`

  try {
    const completion = await openai.chat.completions.create({
      model: DEFAULT_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt },
      ],
      max_tokens: MAX_TOKENS,
      temperature: 0.7,
    })

    return {
      text: completion.choices[0].message.content || '',
      tokensUsed: completion.usage?.total_tokens,
      model: DEFAULT_MODEL,
    }
  } catch (error) {
    console.error('AI generation error:', error)
    throw new Error('Failed to generate AI content')
  }
}

export async function classifyClientResponse(
  clientMessage: string,
  invoice: any | null,
  client: any | null
): Promise<{
  classification: 'PAYMENT_PROMISED' | 'PAYMENT_DISPUTE' | 'EXTENSION_REQUEST' | 'INVOICE_CLARIFICATION' | 'NO_COMMITMENT'
  confidence: number
  reasoning: string
  extractedInfo: {
    promisedDate?: string
    promisedAmount?: number
    disputeReason?: string
    requestedExtensionDays?: number
    questions?: string[]
  }
}> {
  const systemPrompt = `You are an AI that classifies client responses to payment reminders.
Analyze the client's message and classify it into exactly one of these categories:
1. PAYMENT_PROMISED - Client explicitly says they will pay, gives a date or timeframe
2. PAYMENT_DISPUTE - Client disputes the invoice amount, validity, or services
3. EXTENSION_REQUEST - Client asks for more time to pay
4. INVOICE_CLARIFICATION - Client asks questions about the invoice details
4. NO_COMMITMENT - Client responds but doesn't commit to payment, extension, or dispute

Return JSON with: classification, confidence (0-1), reasoning, and extractedInfo with relevant fields.
Be conservative with confidence - only high confidence for explicit statements.`

  const invoiceContext = invoice ? `
Invoice: ${invoice.invoiceNumber}
Amount: ${invoice.amount} ${invoice.currency}
Due: ${invoice.dueDate}
Status: ${invoice.status}` : ''

  const clientContext = client ? `Client: ${client.name} (${client.email})` : ''

  try {
    const completion = await openai.chat.completions.create({
      model: DEFAULT_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `${invoiceContext}\n${clientContext}\n\nClient Message: "${clientMessage}"` },
      ],
      max_tokens: 500,
      temperature: 0.3,
      response_format: { type: 'json_object' },
    })

    const result = JSON.parse(completion.choices[0].message.content || '{}')
    return {
      classification: result.classification || 'NO_COMMITMENT',
      confidence: result.confidence || 0.5,
      reasoning: result.reasoning || '',
      extractedInfo: result.extractedInfo || {},
    }
  } catch (error) {
    console.error('Classification error:', error)
    return {
      classification: 'NO_COMMITMENT',
      confidence: 0,
      reasoning: 'Classification failed',
      extractedInfo: {},
    }
  }
}

export async function generateReplySuggestion(
  prompt: string,
  tone: string
): Promise<AIResult> {
  const systemPrompt = `You are an expert at writing professional replies to client messages about invoices.
Write clear, helpful, and action-oriented responses.
Use the specified tone: ${tone}.
Address the client's specific concern based on the classification provided.
Always include clear next steps.
Never make promises you can't keep or threaten consequences.
Keep responses concise but complete.`

  try {
    const completion = await openai.chat.completions.create({
      model: DEFAULT_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt },
      ],
      max_tokens: MAX_TOKENS,
      temperature: 0.7,
    })

    return {
      text: completion.choices[0].message.content || '',
      tokensUsed: completion.usage?.total_tokens,
      model: DEFAULT_MODEL,
    }
  } catch (error) {
    console.error('Reply generation error:', error)
    throw new Error('Failed to generate reply suggestion')
  }
}