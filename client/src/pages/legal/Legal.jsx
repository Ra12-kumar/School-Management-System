import { useParams } from 'react-router';

// Drafts for review by qualified counsel. They must not be treated as final or as legal advice.
// Text in [square brackets] has to be completed by the operator before public launch.
const PAGES = {
  terms: {
    title: 'Terms of Service',
    sections: [
      ['Who these terms cover', 'These terms apply to schools that register a workspace and to the staff, students and parents they give access to. The service is operated by [legal name and address of the operator].'],
      ['Account responsibilities', 'The school decides who receives an account and what they can do. The school must keep Admin accounts secure, remove access when someone leaves, and have the authority to enter the information it stores. Each user must keep their password and verification codes private.'],
      ['Acceptable use', 'Users must not attempt to access another school or person without permission, disrupt the service, or upload unlawful material.'],
      ['Payment terms', 'Subscription price, billing period, taxes, refunds and the effect of late payment: [to be completed]. Fees that parents pay to a school are a matter between the parent and the school.'],
      ['Third party services', 'The service relies on hosting and database providers, and may connect to messaging, email, storage and payment providers that the operator or school configures. Those providers have their own terms.'],
      ['Availability, liability and ending the agreement', '[To be completed by counsel, including service levels, limits of liability, governing law, notice periods and return of school data after termination.]'],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    sections: [
      ['What is stored', 'Account details such as name, email, phone and roles; sign in records including time, network address and browser; and the school records that the school chooses to enter, which may include information about children and their parents.'],
      ['Why it is used', 'To run the school workspace, secure accounts, keep an audit trail and provide support. The service does not sell personal information and does not use it for advertising.'],
      ['Who is responsible', 'The school decides what student and parent information is collected and why. [The operator] processes it on the school’s instructions. Questions about a student record should go to the school first.'],
      ['Sharing', 'Information is shared only with providers needed to run the service, or where the law requires it. The list of providers and their locations: [to be completed].'],
      ['Retention', 'Retention periods for accounts, academic records, financial records, logs and backups: [to be completed]. Disabled accounts are kept so that past records stay accurate until a deletion or retention rule applies.'],
      ['Communication consent', 'Parents receive notifications inside their account. SMS, email and WhatsApp messages are sent only for the channels a parent has switched on, and consent changes are recorded. WhatsApp messages use the official WhatsApp Business Platform.'],
      ['Your rights', 'You may ask to see, correct or delete your personal information, subject to legal record keeping duties. See Support and data requests.'],
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    sections: [
      ['Cookies we set', 'One strictly necessary cookie named refresh_token keeps you signed in. It cannot be read by scripts, is sent only to the sign in service, and expires within 14 days.'],
      ['Browser storage', 'The school code you last used is saved in your browser so that you do not need to type it again.'],
      ['What we do not use', 'There are no advertising or analytics cookies at present.'],
    ],
  },
  'data-protection': {
    title: 'Data protection',
    sections: [
      ['Separation between schools', 'Each record belongs to one school. The application and the database both restrict every request to the signed in user’s school.'],
      ['Security practices', 'Passwords are stored as Argon2id hashes. Sessions can be revoked, two step verification is available, and administrative changes are written to an audit log that the application cannot edit.'],
      ['Certifications', 'No security certification or legal compliance assessment has been completed or is claimed.'],
      ['Incidents', 'How and when schools and affected people will be told about a data incident: [to be completed].'],
    ],
  },
  support: {
    title: 'Support and data requests',
    sections: [
      ['Getting help', 'Students, parents and staff should contact their school Admin first. School Admins can contact [support email and phone].'],
      ['Account and data deletion', 'Send a request to your school Admin stating your name, school code and what you want removed. The school confirms your identity, checks which records must be kept by law, and disables the account. For permanent deletion the school writes to [privacy contact email]. Response time: [to be completed].'],
      ['Deletion of a whole school workspace', 'A school’s authorised representative must request it in writing. Export needs should be settled before deletion, which cannot be reversed once backups expire.'],
    ],
  },
};

export function Legal() {
  const { slug } = useParams();
  const page = PAGES[slug];
  if (!page) return <p>That page does not exist.</p>;
  return (
    <article className="mx-auto max-w-2xl">
      <h1 className="m-0 text-2xl font-semibold">{page.title}</h1>
      <p className="border-warning text-warning rounded-control border px-3 py-2 text-sm">
        Draft for legal review. This text has not been approved by counsel and is not ready for public launch.
      </p>
      {page.sections.map(([heading, text]) => (
        <section key={heading} className="mt-5">
          <h2 className="m-0 text-base font-semibold">{heading}</h2>
          <p className="mt-1 mb-0">{text}</p>
        </section>
      ))}
    </article>
  );
}
