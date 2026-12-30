// Starting a WhatsApp chat with a contact. A company with several numbers has to say which one a new chat runs on:
// when there is no chat with this person yet and more than one number is open to the user, the screen asks.
import { api } from './api.js';

let asker = null; // set by the picker mounted once in the app: (numbers) => Promise<number id | null>
export const setNumberAsker = (fn) => { asker = fn; };

// Returns the conversation id, or null when the person closed the question without choosing.
export async function startChat(contactId) {
  const by = await api(`/conversations/by-contact/${contactId}`);
  let numberId = null;
  if (!by.conversation && (by.numbers || []).length > 1) {
    numberId = asker ? await asker(by.numbers) : by.numbers[0].id;
    if (!numberId) return null;
  }
  return (await api('/conversations', { method: 'POST', body: { contact_id: contactId, ...(numberId ? { number_id: numberId } : {}) } })).id;
}
