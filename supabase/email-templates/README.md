# Supabase auth emails

Six templates, one per entry under **Supabase → Authentication → Emails**.
Open each one, paste the whole file into the HTML box, set the subject line
listed below, and save.

| File | Supabase template | Subject line to set |
|---|---|---|
| `confirm-signup.html` | Confirm sign up | Confirm your email address |
| `invite.html` | Invite user | Your training platform access is ready |
| `magic-link.html` | Magic link or OTP | Your sign-in link |
| `change-email.html` | Change email address | Confirm your new email address |
| `reset-password.html` | Reset password | Set a new password |
| `reauthentication.html` | Reauthentication | Your verification code |

## Before the templates can be edited

Free-tier projects on Supabase's built-in sender can't edit these templates,
and that sender only delivers to project-team addresses at 2 messages/hour.
Connect custom SMTP first, under **Authentication → Emails → SMTP Settings**:

| Field | Value |
|---|---|
| Sender email | `careers@remoteroleshub.com` |
| Sender name | `Remote Roles Hub` |
| Host | `smtp.hostinger.com` |
| Port | `465` (or `587` if 465 throws an encryption error) |
| Username | `careers@remoteroleshub.com` — the full address |
| Password | that mailbox's password |

Then raise **Authentication → Rate Limits → emails sent per hour**. Turning on
custom SMTP lifts the cap from 2/hour to 30/hour, which is still below a full
cohort.

## Template variables

Supabase substitutes these. Each template only uses what its own flow provides:

- `{{ .ConfirmationURL }}` — the action link. **Not available in Reauthentication.**
- `{{ .Token }}` — the 6-digit code.
- `{{ .Email }}` — the recipient. Not used in Reauthentication.
- `{{ .NewEmail }}` — Change email address only.

`reauthentication.html` therefore has no button, because there is no link to
put on one.

## How these are built

Table layout with inline styles, which is what email clients actually render.
On top of that:

- **Preheader** — the hidden line the inbox shows next to the subject.
  Without it, clients pull the first words of the body, which looks sloppy.
- **Dark mode** — a `prefers-color-scheme` block recolours the card for Apple
  Mail, iOS and Outlook.com. Clients that ignore it keep the light palette.
- **Outlook buttons** — a VML `roundrect` for Outlook on Windows, which
  ignores padding and border-radius on an anchor, with the normal anchor for
  everything else.
- **Plain-text fallback link** under every button, for clients that strip them.

## Logo

`https://app.remoteroleshub.com/brand/rr-logo-email.png`, served from the
training platform. It must stay reachable or the masthead shows a broken
image — the file lives at `public/brand/rr-logo-email.png` in this repo.

Do **not** point it at `remoteroleshub.com`; the marketing site doesn't serve
that path and the image 404s.

## Deliverability

Sending through Hostinger's SMTP from `careers@remoteroleshub.com` means SPF
and DKIM need to be published on `remoteroleshub.com`. Hostinger treats those
as manual configuration. Send one invite to yourself and confirm it lands in
the inbox rather than spam before inviting a cohort.
