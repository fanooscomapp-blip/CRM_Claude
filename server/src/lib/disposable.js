// Throwaway mailbox services. An address there cannot be reached later, so it cannot own a company account.
const DOMAINS = new Set(`mailinator.com guerrillamail.com guerrillamail.net guerrillamail.org sharklasers.com grr.la 10minutemail.com 10minutemail.net tempmail.com temp-mail.org
temp-mail.io tempmailo.com tempail.com throwawaymail.com yopmail.com yopmail.fr yopmail.net getnada.com nada.email maildrop.cc mailnesia.com trashmail.com trashmail.net
trashmail.de dispostable.com fakeinbox.com fakemailgenerator.com emailondeck.com mintemail.com mytemp.email mohmal.com moakt.com tmpmail.org tmpmail.net tempr.email
discard.email spamgourmet.com mailcatch.com inboxkitten.com burnermail.io 33mail.com anonaddy.me tmail.ws luxusmail.org 1secmail.com 1secmail.net 1secmail.org
emltmp.com dropmail.me minuteinbox.com tempinbox.com spam4.me mail.tm internxt.com instantemailaddress.com harakirimail.com mailsac.com temporary-mail.net
tempemail.net tempmailaddress.com disposablemail.com cs.email mailpoof.com byom.de wegwerfmail.de einrot.com armyspy.com cuvox.de dayrep.com fleckens.hu gustr.com
jourrapide.com rhyta.com superrito.com teleworm.us`.split(/\s+/));
export const isDisposable = (email) => DOMAINS.has(String(email).split('@').pop().toLowerCase());
