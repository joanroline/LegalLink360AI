import express, { Request, Response } from 'express';
import twilio from 'twilio';
import { RetrievalService } from './services/retrievalService';
import { LLMService } from './services/llmService';

const router = express.Router();
const retrievalService = new RetrievalService();
const llmService = new LLMService();
const conversations: Record<string, Array<{role: string, content: string}>> = {};

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);

function truncateForWhatsApp(text: string, maxLength: number = 1200): string {
  text = text.replace(/#{1,6}\s/g, '');
  text = text.replace(/\*\*(.*?)\*\*/g, '*$1*');
  text = text.replace(/\[(.*?)\]\(.*?\)/g, '$1');
  text = text.replace(/---/g, '');
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...\n\n_Send "more" for full details._';
}

function isGreeting(msg: string): boolean {
  const greetings = [
    'hi', 'hello', 'hey', 'good morning', 'good afternoon',
    'good evening', 'hie', 'howdy', 'greetings', 'salut',
    'hi there', 'hello there', 'whats up', "what's up",
    'sawa', 'ola', 'yo', 'sup'
  ];
  return greetings.some(g => msg.toLowerCase().trim() === g ||
    msg.toLowerCase().trim().startsWith(g + ' '));
}

function isAppreciation(msg: string): boolean {
  const appreciation = [
    'thank you', 'thanks', 'thankyou', 'thank u', 'thx', 'ty',
    'well done', 'welldone', 'great', 'awesome', 'excellent',
    'good job', 'nice', 'brilliant', 'amazing', 'wonderful',
    'helpful', 'very helpful', 'that helped', 'that was helpful',
    'perfect', 'superb', 'fantastic', 'appreciated', 'i appreciate',
    'asante', 'webale', 'gyebale', 'okay thanks', 'ok thanks',
    'cool', 'noted', 'got it', 'understood'
  ];
  return appreciation.some(a => msg.toLowerCase().trim() === a ||
    msg.toLowerCase().trim().startsWith(a + ' ') ||
    msg.toLowerCase().trim().includes(a));
}

// Handle bot identity questions
if (incomingMsg.toLowerCase().includes('your name') ||
    incomingMsg.toLowerCase().includes('who are you') ||
    incomingMsg.toLowerCase().includes('what are you')) {
  await sendWhatsAppMessage(from,
    `🤖 I'm *LegaLink360 AI*, your legal assistant for Uganda law!\n\nI'm powered by AI and trained on Uganda's legal documents to help you understand your rights and the law.\n\nAsk me any legal question to get started! ⚖️`
  );
  return;
}

async function sendWhatsAppMessage(to: string, body: string) {
  await twilioClient.messages.create({
    from: process.env.TWILIO_WHATSAPP_NUMBER!,
    to: to,
    body: body
  });
}

router.post('/webhook', async (req: Request, res: Response) => {
  const incomingMsg = req.body.Body?.trim();
  const from = req.body.From;

  console.log(`[WhatsApp] Message from ${from}: ${incomingMsg}`);

  // Respond to Twilio IMMEDIATELY
  res.type('text/xml').send('<?xml version="1.0" encoding="UTF-8"?><Response/>');

  if (!incomingMsg) return;

  try {
    // New user - send welcome message
    if (!conversations[from]) {
      conversations[from] = [];
      await sendWhatsAppMessage(from,
        `👋 Welcome to LegaLink360!\n\nI'm your AI legal assistant for Uganda law.\n\nI can help you with:\n• 👨‍👩‍👧 Family & divorce law\n• 🏢 Corporate & business law\n• 🏠 Land & property law\n• ⚖️ Criminal law\n• 👷 Employment law\n• 📋 Tax law\n• 📜 Constitutional law\n\n*Commands:*\n• Send *menu* - Browse topics\n• Send *help* - Get assistance\n• Send *more* - Get full answer\n\nJust ask me your legal question! ⚖️`
      );
      return;
    }

    // Handle greetings
    if (isGreeting(incomingMsg)) {
      await sendWhatsAppMessage(from,
        `👋 Hello again! How can I help you today?\n\nAsk me any legal question about Uganda law or send *menu* to browse topics.`
      );
      return;
    }

    // Handle appreciation
    if (isAppreciation(incomingMsg)) {
      await sendWhatsAppMessage(from,
        `😊 You're welcome! I'm glad I could help.\n\nFeel free to ask me any other legal questions anytime.\n\n⚖️ *LegaLink360 — Legal knowledge at your fingertips!*`
      );
      return;
    }

    // Handle menu command
    if (incomingMsg.toLowerCase() === 'menu') {
      await sendWhatsAppMessage(from,
        `📋 *LegaLink360 Menu*\n\n` +
        `*Legal Topics:*\n` +
        `• 👨‍👩‍👧 Family & divorce law\n` +
        `• 🏢 Corporate & business law\n` +
        `• 🏠 Land & property law\n` +
        `• ⚖️ Criminal law\n` +
        `• 👷 Employment law\n` +
        `• 📋 Tax law\n` +
        `• 📜 Constitutional law\n\n` +
        `*Commands:*\n` +
        `• Send *menu* - Show this menu\n` +
        `• Send *help* - Get assistance\n` +
        `• Send *more* - Get full answer\n\n` +
        `Just type your legal question to get started! ⚖️`
      );
      return;
    }

    // Handle help command
    if (incomingMsg.toLowerCase() === 'help') {
      await sendWhatsAppMessage(from,
        `🆘 *LegaLink360 Help*\n\n` +
        `I'm an AI legal assistant trained on Uganda law.\n\n` +
        `*How to use me:*\n` +
        `• Ask any legal question in plain English\n` +
        `• Send *more* if the answer is cut off\n` +
        `• Send *menu* to browse topics\n\n` +
        `*Example questions:*\n` +
        `• "How do I register a company in Uganda?"\n` +
        `• "What are the grounds for divorce?"\n` +
        `• "What is the minimum wage in Uganda?"\n` +
        `• "What are my rights if arrested?"\n\n` +
        `⚖️ *Disclaimer:* I provide legal information, not legal advice. For specific cases consult a lawyer at *legalink360.com*`
      );
      return;
    }

    // Handle "more" command
    if (incomingMsg.toLowerCase() === 'more') {
      const lastAnswer = conversations[from]
        .filter(m => m.role === 'assistant')
        .pop();
      if (lastAnswer) {
        const part2 = lastAnswer.content.substring(1200);
        if (part2.length === 0) {
          await sendWhatsAppMessage(from, 'You have received the full answer already.');
        } else {
          await sendWhatsAppMessage(from, truncateForWhatsApp(part2, 1200));
        }
      } else {
        await sendWhatsAppMessage(from, 'No previous answer found. Please ask a legal question.');
      }
      return;
    }

    // Legal question — search and answer
    await sendWhatsAppMessage(from, '⏳ Searching Uganda law database, please wait...');
    conversations[from].push({ role: 'user', content: incomingMsg });

    const documents = await retrievalService.semanticSearch(incomingMsg);
    console.log(`[WhatsApp] Found ${documents.length} documents`);

    // No relevant documents found
    if (documents.length === 0) {
      await sendWhatsAppMessage(from,
        `ℹ️ I don't have information on that topic.\n\nKindly ask me a legal question about Uganda law.\nSend *menu* to see what topics I can help with.`
      );
      return;
    }

    const answer = await llmService.generateAnswer(incomingMsg, documents);
    console.log(`[WhatsApp] Answer length: ${answer.length} chars`);

    conversations[from].push({ role: 'assistant', content: answer });

    if (conversations[from].length > 10) {
      conversations[from] = conversations[from].slice(-10);
    }

    const truncated = truncateForWhatsApp(answer);
    await sendWhatsAppMessage(from, truncated);
    console.log(`[WhatsApp] Sent response to ${from}`);

  } catch (error) {
    console.error('[WhatsApp] Error:', error);
    await sendWhatsAppMessage(from, '⚠️ Sorry, I encountered an error. Please try again.');
  }
});

export default router;
