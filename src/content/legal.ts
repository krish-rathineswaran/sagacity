export interface LegalSection {
  heading: string;
  body: string[];
  list?: string[];
}

export interface LegalDocument {
  slug: 'terms' | 'privacy';
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}

const REPO_URL = 'https://github.com/krish-rathineswaran/sagacity';

export const TERMS_OF_SERVICE: LegalDocument = {
  slug: 'terms',
  title: 'Terms of Service',
  updated: 'December 25, 2026',
  intro:
    'These terms cover your use of the hosted Sagacity service. The Sagacity source code is available under the MIT License.',
  sections: [
    {
      heading: '1. About Sagacity',
      body: [
        'Sagacity is a research workspace that helps you find academic papers, extract claims, compare findings, and draft a literature review.',
      ],
    },
    {
      heading: '2. Research aid, not professional advice',
      body: [
        'Sagacity is a research aid. It does not give legal, medical, financial, or other professional advice. Papers, metadata, and citations come from third-party indexes. AI output can be wrong or incomplete. Check each source and citation before you use it in a paper, report, or decision.',
      ],
    },
    {
      heading: '3. Your account',
      body: ['You are responsible for your account and for what happens under it.'],
      list: [
        'Give an accurate name and email address.',
        'Be old enough to use the service in your country.',
        'Keep your password safe.',
        `Tell us through the GitHub repository (${REPO_URL}) if you think your account is compromised.`,
      ],
    },
    {
      heading: '4. Acceptable use',
      body: ['Do not:'],
      list: [
        'Break the law, or help others do so.',
        'Upload or share content that you do not have the right to share.',
        'Attack the service, probe it for weaknesses without permission, or try to bypass rate limits, use caps, or access control.',
        'Scrape the service, resell it, or use it to build a competing dataset.',
        'Send malware, spam, or harmful content through the service.',
      ],
    },
    {
      heading: '5. Your content',
      body: [
        'You keep ownership of the projects, questions, notes, feedback, and drafts you create. You give us permission to store and process this content only to run the service for you. The Privacy Policy describes this.',
      ],
    },
    {
      heading: '6. Third-party content and services',
      body: [
        'Sagacity uses academic indexes (OpenAlex, Semantic Scholar, Crossref, arXiv), AI providers (Cloudflare Workers AI as the main research engine, Groq as an automatic fallback, Adaption Labs for feedback adaptation, and other optional providers when configured), and a database host to run the service. Providers receive only the content needed for the step you started, and their own terms apply to that processing. Papers and citations belong to their authors and publishers. Your use of a paper is subject to its license and the terms of the source.',
      ],
    },
    {
      heading: '7. Availability and changes',
      body: [
        'We can change, pause, or stop the service or any feature at any time. We try to keep the service available, but we do not promise it will be free of errors or downtime. Daily use limits and rate limits apply.',
      ],
    },
    {
      heading: '8. Disclaimer',
      body: ['The service is provided "as is" and "as available", without warranties of any kind, to the fullest extent allowed by law.'],
    },
    {
      heading: '9. Limitation of liability',
      body: [
        'To the fullest extent allowed by law, we are not liable for indirect, incidental, or consequential losses, or for lost data, lost research time, or claims based on papers or AI output you use. If local law does not allow this limit, our total liability is limited to the amount you paid us in the 12 months before the claim (or zero, if the service is free).',
      ],
    },
    {
      heading: '10. Ending use',
      body: [
        `You can stop using Sagacity at any time. We can suspend or end access if you break these terms. You can ask us to delete your account through the GitHub repository (${REPO_URL}).`,
      ],
    },
    {
      heading: '11. Changes to these terms',
      body: [
        'We can update these terms. When we do, we change the date at the top of this page. If a change is important, we will tell users in the app. If you keep using the service after an update, you accept the new terms.',
      ],
    },
    {
      heading: '12. Contact',
      body: [`For questions about these terms, open an issue at ${REPO_URL}.`],
    },
  ],
};

export const PRIVACY_POLICY: LegalDocument = {
  slug: 'privacy',
  title: 'Privacy Policy',
  updated: 'December 25, 2026',
  intro: 'This policy explains what Sagacity collects, why, and who receives it.',
  sections: [
    {
      heading: '1. What we collect',
      body: [
        'Account data: your name, email address, a hash of your password (scrypt), and a hash of your session token.',
        'AI settings: if you save your own provider in Settings, we store your provider choice, model, base URL, and API key on our server. The key is never sent back to the browser.',
        'Research content: projects, research questions, saved and rejected papers, extracted claims and analyses, feedback, search plans, notes, syntheses, review outlines and drafts, and preferences.',
        'Paper documents: PDF text that Sagacity extracts and stores so you can cite pages and sections.',
        'Technical data: server logs record basic request data such as time, route, status code, and a shortened address, to run the service and block abuse. We do not log passwords, session tokens, or API keys.',
      ],
    },
    {
      heading: '2. How we use it',
      body: ['We use your data to run the service.'],
      list: [
        'Run your account and keep you signed in.',
        'Search, analyze, compare, and draft with your research content.',
        'Change the search plan when you give feedback.',
        'Apply rate limits and the daily AI use cap.',
        'Find and fix errors and keep the service secure.',
      ],
    },
    {
      heading: '3. Who receives data',
      body: ['We share only what a task needs. We do not sell your data, and we do not use your content for ads.'],
      list: [
        'Academic indexes (OpenAlex, Semantic Scholar, Crossref, arXiv) receive your search queries and paper identifiers.',
        'AI providers receive the research question, project brief, paper titles, abstracts or extracted text, and feedback needed for the step you started. Cloudflare Workers AI is the main research engine, and Groq is used as an automatic fallback when Cloudflare is unavailable, rate-limited, or out of quota. Adaption Labs handles feedback adaptation, and Kilo, OpenRouter, Pollinations, or a custom OpenAI-compatible endpoint may be used when configured. API keys stay on our server.',
        'Database host (Supabase, when DATABASE_URL is set) stores your data.',
        'Hosting provider runs the server.',
      ],
    },
    {
      heading: '4. Cookies and browser storage',
      body: [
        'Sagacity sets one cookie, sagacity_session, to keep you signed in. It is HttpOnly and SameSite=Lax, and it is also Secure and partitioned over HTTPS. We do not use analytics, advertising cookies, or trackers. We do not store sign-in tokens in localStorage.',
      ],
    },
    {
      heading: '5. How long we keep data',
      body: [
        'We keep your account and research content until you ask us to delete your account. Server logs are kept for a short time for security and error checks. When you sign out, the session ends and its token stops working at once.',
      ],
    },
    {
      heading: '6. Your choices',
      body: [
        `To ask for a copy of your data, ask us to correct or delete your data or account, object to how we use your data, or end use of the service, contact us at ${REPO_URL}. We may need to confirm that you own the account before we act.`,
      ],
    },
    {
      heading: '7. Security',
      body: [
        'Passwords are hashed. Session tokens are stored as hashes. Keys stay on the server. Row-Level Security keeps each account\u2019s data separate. Access to private and local network addresses is blocked when the server fetches PDFs.',
      ],
    },
    {
      heading: '8. Children',
      body: ['Sagacity is not for children under 16. We do not knowingly collect data from children.'],
    },
    {
      heading: '9. International use',
      body: [
        'Your data may be stored and processed in other countries where our providers run. We use the safeguards our providers offer for these transfers.',
      ],
    },
    {
      heading: '10. Changes to this policy',
      body: ['We can update this policy. When we do, we change the date at the top of this page. If a change is important, we will tell users in the app.'],
    },
    {
      heading: '11. Contact',
      body: [`For privacy questions or requests, contact us at ${REPO_URL}.`],
    },
  ],
};

export function legalDocumentFor(slug: string): LegalDocument | null {
  if (slug === '/terms') return TERMS_OF_SERVICE;
  if (slug === '/privacy') return PRIVACY_POLICY;
  return null;
}
