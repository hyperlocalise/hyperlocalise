/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
/** The subject line, which the email holds in a meta tag. */
export const EMAIL_SUBJECT = "Pack light for the hills";
export const EMAIL_PREHEADER = "Three bags, one long weekend";

/**
 * A marketing email as email builders write them: tables for layout, styles and conditional
 * comments in the head, inline styles, a button, and text on lines of its own inside its cell.
 * The shop is made up. The AI mock returns a text with MOCK_AI_KEEP in it as it is.
 */
export const HTML_EMAIL = `<!DOCTYPE html>
<html lang="en-US" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="email subject" content="${EMAIL_SUBJECT}">
  <meta name="preheader" content="${EMAIL_PREHEADER}">
  <title>The weekend edit</title>
  <style type="text/css">
    body { margin: 0; background: #f4f1ea; }
    .button > a { color: #ffffff; text-decoration: none; }
    @media (max-width: 600px) { .column { width: 100% !important; } }
  </style>
  <!--[if mso]><style>td { font-family: Arial, sans-serif; }</style><![endif]-->
</head>
<body style="margin:0;padding:0" bgcolor="#f4f1ea">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center" style="padding:24px 0">
        <a href="https://shop.example.com/?ref=<%link%>"><img src="https://img.example.com/logo.png" width="120" height="40" alt="MOCK_AI_KEEP_Norrvale" style="display:block"></a>
      </td>
    </tr>
    <tr>
      <td class="column" style="padding:0 32px">
        <h1 style="font-size:28px;line-height:34px">Pack less, see more</h1>
        <p style="color:#33302b">Hello \${first_name}, your next trip starts here \u{1F392}</p>
        <p>Read our <a href="https://shop.example.com/guide?utm_source=mail&amp;id=\${guide_id}" target="_blank" style="color:#0a5c4a"><b>packing guide</b></a> before you leave.</p>
      </td>
    </tr>
    <tr>
      <td style="padding:16px 32px">
        Every bag is waterproof
      </td>
    </tr>
    <tr>
      <td>
        <table role="presentation" width="100%">
          <tr>
            <td>Small bag</td>
            <td align="right">24.50</td>
            <td align="center">—</td>
          </tr>
          <tr>
            <td>Free delivery on orders ≥ 60 EUR</td>
            <td align="right">3</td>
            <td align="center">&nbsp;</td>
          </tr>
          <tr>
            <td>\${voucher}</td>
            <td colspan="2"><%expiry%></td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" class="button" bgcolor="#0a5c4a" style="border-radius:4px">
        <a href="<%link%>" target="_blank" style="display:inline-block;padding:12px 24px">Shop the bags</a>
      </td>
    </tr>
    <tr>
      <td style="font-size:12px;color:#777777">
        <p>You get this email because you signed up in our shop.<br><a href="https://shop.example.com/unsubscribe?u=\${user_id}">Unsubscribe</a></p>
      </td>
    </tr>
  </table>
</body>
</html>
`;
