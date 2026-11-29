import type { LegalPageContent } from './types';

export const PRIVACY_POLICY_CONTENT: LegalPageContent = {
  title: 'Privacy Policy',
  intro:
    'Chairside ("we", "us") operates a dental staffing platform for clinics, dental groups, and dental professionals in Canada. This policy describes what we collect, why we use it, and the choices you have.',
  sections: [
    {
      title: 'Who this applies to',
      bullets: [
        'Clinic owners — people who create and manage an individual clinic or multi-location group account.',
        'Workers (candidates) — dental professionals who browse roles and fill-ins, apply, and message clinics.',
      ],
    },
    {
      title: 'Information we collect',
      bullets: [
        'Account information: name, email, role (clinic or worker), and a hashed password when you sign in with email and password. Apple or Google sign-in may be used instead of a password.',
        'Clinic and group profile information: practice or group name, locations, addresses, phone, website, practice details (for example specialties, software, team size), logos, and practice doctor photos.',
        'Worker profile information: professional role type, experience, skills, availability, travel preferences, city and address you provide, and optional contact details.',
        'Application materials: resumes, profile photos, cover or application-kit materials, and answers to clinic screening questions.',
        'Hiring activity: role and fill-in postings, applications, interview scheduling, outreach and open-inquiry messages, and messages between clinics and workers.',
        'Clinic-side hiring notes: private notes, tags, and follow-ups clinics store about candidates for their own hiring workflow.',
        'Location-related data: addresses and map coordinates you enter for clinics or your worker profile. We do not continuously track device GPS.',
        'Notification preferences: push, in-app, and optional SMS opt-in for fill-in alerts, including your mobile number when you enable text alerts.',
        'Billing information for clinic accounts: fill-in credit purchases and balance, free fill-ins used, and provider customer identifiers needed to process purchases. Payment card details are handled by Apple or Stripe — we do not store full card numbers.',
        'Support messages: name, email, subject, and message you submit through the Support form.',
        'Device and usage data: push notification tokens, basic device information for notification delivery, product analytics events about how you use the app and website (for example screens viewed and key actions such as applying or opening a listing from an SMS link), and session recordings that help us understand how the product is used (typed input fields are masked).',
      ],
    },
    {
      title: 'How we use information',
      bullets: [
        'Provide staffing features: post and browse roles and fill-ins (including nearby listings from other clinics), apply, message, schedule interviews, send outreach, and manage hiring workflows.',
        'Match and display relevant opportunities based on role, location, and preferences.',
        'Show limited worker location context to clinics (typically city and province, not full street address) while storing the address you provide for matching and your profile.',
        'Authenticate you and keep your account secure.',
        'Send transactional notifications about applications, messages, interviews, and fill-in alerts (including optional SMS when you opt in).',
        'Process clinic fill-in credit purchases and track free fill-ins and credit balances.',
        'Respond to support messages you submit through the Support page.',
        'Understand product usage so we can improve reliability and the experience (via analytics events; we do not sell this data).',
        'Improve reliability, prevent abuse, and support customers.',
      ],
    },
    {
      title: 'Third-party services',
      paragraphs: [
        'We use trusted processors to operate Chairside. They process data on our behalf under contractual safeguards:',
      ],
      bullets: [
        'Supabase — authentication, database (including in-app notification history), file storage, and server functions.',
        'Mapbox — address search and map display.',
        'Pingram — optional SMS and transactional email (including Support form delivery).',
        'Expo — native push notification delivery on iOS and Android.',
        'RevenueCat — purchase handling and billing sync for clinic fill-in credits.',
        'Apple — Sign in with Apple, and App Store in-app purchases on iOS.',
        'Google — Sign in with Google when you choose that option.',
        'Stripe — payment processing for web billing.',
        'Vercel Analytics — anonymous website usage on our web app only.',
        'PostHog — product analytics and session recordings on the native apps and website (including SMS listing-link opens and related funnel events). Typed inputs are masked. We do not intentionally send phone numbers, message bodies, or invite tokens as analytics properties.',
      ],
    },
    {
      title: 'Sharing',
      paragraphs: [
        'We do not sell your personal information. We share information only as needed to operate the service:',
      ],
      bullets: [
        'Between clinics and workers when you apply, message, appear in outreach workflows, or participate in hiring.',
        'With workers and with other clinics in your province when your roles and fill-ins are live. Live postings, including your clinic name, location, and any pay you list, are shown to workers and in nearby listings for other clinics.',
        'Within a group organization so the group account can run hiring for its locations.',
        'With service providers listed above.',
        'When required by law or to protect rights, safety, and security.',
      ],
    },
    {
      title: 'Retention and account deletion',
      paragraphs: [
        'You can delete your account from Profile → Account in the app.',
        'When a worker or clinic owner deletes their account, we remove the login, profile, and uploaded files such as photos, resumes, and logos. For clinic owners, the organization and locations are removed, and live postings are closed.',
        'Some historical application and message records may remain visible to the other party as needed for hiring context, marked as no longer on Chairside. Personal details in those records are removed or masked where possible (for example, message bodies from the deleted account may be replaced with a removed placeholder). Clinic-side private notes tied to a deleted worker profile are removed with that profile.',
        'Apple, Stripe, and RevenueCat may retain billing records according to their own policies and applicable law.',
        'We retain other data only as long as needed for the purposes above, unless a longer period is required by law. Support emails delivered to our inbox may be retained outside the app to handle your request.',
      ],
    },
    {
      title: 'Your choices',
      bullets: [
        'Update profile and notification preferences in the app.',
        'Opt out of push notifications per category under Profile → Notifications, or disable push at the device level.',
        'Opt in or out of fill-in SMS alerts in the app. SMS is only sent with your explicit consent.',
        'Delete your account at any time from Profile → Account.',
        'Contact us through the Support page to request access, correction, or deletion help.',
      ],
    },
    {
      title: 'Security',
      paragraphs: [
        'We use industry-standard measures including encrypted connections, access controls, and row-level security in our database. No method of transmission or storage is completely secure.',
      ],
    },
    {
      title: 'Children',
      paragraphs: [
        'Chairside is intended for working dental professionals and authorized clinic hiring contacts who are at least 18 years old. It is not directed to children, and we do not knowingly collect information from anyone under 18.',
      ],
    },
    {
      title: 'Changes',
      paragraphs: [
        'We may update this policy from time to time. We will post the revised version on this page and update the "Last updated" date.',
      ],
    },
    {
      title: 'Contact',
      paragraphs: [
        'Contact us through the Support page in the app or on our website.',
      ],
    },
  ],
};
