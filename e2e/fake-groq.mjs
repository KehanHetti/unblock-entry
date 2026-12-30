// TEST DOUBLE for browser tests only. It stands in for Groq so the workflow can be tested without a key.
// Nothing it returns says anything about real model quality.
import { createServer } from 'node:http';

const first = (s) => s.split(' ')[0];

function draft(f) {
  return { opening: `Hi ${first(f.recipient)},\n\nA note on the items below.`,
    closing: f.stage === 'friendly' ? 'Could you send these when you can?' : 'Please reply with an expected delivery date.', notes: [] };
}

function reply({ message }) {
  const s = (itemId, action, quote, explanation) => ({ itemId, action, quote, dateExpression: null, proposedDate: null, uncertainty: null, explanation });
  return { suggestions: message.startsWith('Cedar comments attached')
    ? [s('OI-012', 'claimed_delivered', 'Cedar comments attached', 'Says the Cedar response is attached.'),
       s('OI-011', 'date_unclear', 'Final to follow', 'The final study is still to come.')]
    : [] };
}

createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.method !== 'POST') return res.end('ok');
    const { messages, response_format } = JSON.parse(body);
    const input = JSON.parse(messages[1].content);
    const out = response_format.json_schema.name === 'reminder_email' ? draft(input) : reply(input);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ model: 'test-double', choices: [{ message: { content: JSON.stringify(out) } }] }));
  });
}).listen(4010);
