import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import db from '../db';
import { parseRequirementsFromEmail, parseWithLLM } from '../parser';
import { Server as SocketIOServer } from 'socket.io';

async function ingestEmail(fromAddress: string, subject: string, bodyText: string, io: SocketIOServer) {
  const emailId = uuid();
  db.prepare(
    `INSERT INTO raw_emails (id, from_address, subject, body_text, parsed) VALUES (?, ?, ?, ?, 1)`
  ).run(emailId, fromAddress, subject, bodyText);

  let parsedSpec = parseRequirementsFromEmail(bodyText);
  if (parsedSpec.nodes.length <= 1) {
    // rule-based parser found little -> try LLM fallback if configured
    const llmResult = await parseWithLLM(bodyText).catch(() => null);
    if (llmResult && llmResult.nodes?.length) parsedSpec = llmResult;
  }

  const requestId = uuid();
  db.prepare(
    `INSERT INTO requests (id, raw_email_id, customer_email, title, parsed_summary, status)
     VALUES (?, ?, ?, ?, ?, 'NEW')`
  ).run(requestId, emailId, fromAddress, subject || 'Hosting request', JSON.stringify(parsedSpec));

  const request = db.prepare(`SELECT * FROM requests WHERE id = ?`).get(requestId);
  io.emit('new-request', request);
  return request;
}

export function emailRouter(io: SocketIOServer) {
  const router = Router();

  // Simulates inbound email (also the target for a real provider webhook,
  // e.g. SendGrid/Mailgun Inbound Parse, which POSTs from/subject/text the same way).
  router.post('/webhooks/inbound-email', async (req, res) => {
    const { from, subject, body } = req.body;
    if (!from || !body) return res.status(400).json({ error: 'from and body are required' });
    const request = await ingestEmail(from, subject || '(no subject)', body, io);
    res.status(201).json(request);
  });

  router.get('/emails/:id', (req, res) => {
    const row = db.prepare(`SELECT * FROM raw_emails WHERE id = ?`).get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Not found' });
    res.json(row);
  });

  return router;
}

/**
 * Optional real IMAP polling. Only starts if IMAP_HOST/USER/PASSWORD are set
 * in the environment. Polls the inbox for unseen mail on an interval,
 * ingests each message the same way the simulate endpoint does, and marks
 * messages as seen.
 */
export function startImapPolling(io: SocketIOServer) {
  const { IMAP_HOST, IMAP_USER, IMAP_PASSWORD } = process.env;
  if (!IMAP_HOST || !IMAP_USER || !IMAP_PASSWORD) {
    console.log('[email] IMAP not configured — real inbox polling disabled. Use POST /api/webhooks/inbound-email to simulate.');
    return;
  }

  const intervalMs = Number(process.env.IMAP_POLL_INTERVAL_MS || 30000);

  const poll = async () => {
    const client = new ImapFlow({
      host: IMAP_HOST,
      port: Number(process.env.IMAP_PORT || 993),
      secure: process.env.IMAP_TLS !== 'false',
      auth: { user: IMAP_USER, pass: IMAP_PASSWORD },
      logger: false,
    });

    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        for await (const message of client.fetch({ seen: false }, { source: true })) {
          const parsed = await simpleParser(message.source as Buffer);
          await ingestEmail(
            parsed.from?.text || 'unknown@customer.com',
            parsed.subject || '(no subject)',
            parsed.text || '',
            io
          );
          await client.messageFlagsAdd(message.uid, ['\\Seen'], { uid: true });
        }
      } finally {
        lock.release();
      }
      await client.logout();
    } catch (err) {
      console.error('[email] IMAP poll error:', err);
    }
  };

  console.log(`[email] Starting IMAP polling every ${intervalMs}ms for ${IMAP_USER}`);
  poll();
  setInterval(poll, intervalMs);
}
