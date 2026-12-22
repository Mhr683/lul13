import type { PolicySection } from './policies';

// What a customer is told before their account is deleted: the page /delete-account (for people and for crawlers) and
// the panel that asks for it. Whoever changes what server/accountDeletion.ts deletes or keeps changes this text too.

/** Days between the request and the deletion; the customer can keep the account until then */
export const DELETE_WAIT_DAYS = 7;
/** What the customer types to confirm */
export const DELETE_WORD = 'DELETE';

export const ACCOUNT_DELETION: { intro: string; sections: PolicySection[] } = {
  intro: `You can delete your account and the personal details saved with it at any time. It is free. Nothing is deleted for ${DELETE_WAIT_DAYS} days after you ask, so you can still change your mind.`,
  sections: [
    {
      title: 'How to delete your account',
      points: [
        'Sign in and open this page, or My Account and then "Delete my account".',
        'Read what will be deleted. We check that no order, payment, return or refund of yours is still open.',
        `We e-mail a 6-digit code to the address of your account. Type the code and the word ${DELETE_WORD}.`,
        `Your account is deleted after ${DELETE_WAIT_DAYS} days. Until then, sign in and press "Keep my account" to stop it.`,
      ],
    },
    {
      title: 'What is deleted',
      points: [
        'Your login, name, mobile number, profile photo and saved delivery addresses.',
        'Your notifications and the devices that get them, shops you follow, back-in-stock alerts, saved carts, likes, and your access to a shop you help.',
        'Your referral link and any referral credit you have not used.',
        'Help chats sent with your e-mail address that are not about an order.',
      ],
    },
    {
      title: 'What stays without your name',
      points: ['Reviews, ratings and questions you wrote, and help chats about an order. They no longer show or keep your name, e-mail or account.'],
    },
    {
      title: 'What we must keep',
      points: [
        'Your orders with their delivery details, payments, refunds, returns and order chats. These are business records: tax law in Pakistan asks for at least 6 years. They also settle a later complaint about an order.',
        'How many earlier orders to your mobile number were delivered, cancelled or came back, to prevent fraud with cash on delivery.',
        'Your choice not to get reminder e-mails from us, and a note that the account was deleted, without your name or e-mail.',
        'Safety copies of our database still hold the deleted details until they are replaced, normally within about 8 days.',
      ],
    },
    {
      title: 'When an account cannot be deleted yet',
      points: [
        'While an order, a payment, a return or a refund is still open. This protects your money and your parcel.',
        'Shop owners: the orders, payouts and balance of the shop have to be settled first. Please contact us.',
        'If something new opens during the waiting time, for example you place an order, we stop the deletion and tell you by e-mail.',
      ],
    },
    {
      title: 'If you did not ask for it',
      points: ['We e-mail you as soon as a deletion is asked for. Sign in, press "Keep my account" and change the password of your e-mail and of your account.'],
    },
  ],
};
