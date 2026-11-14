# Reference Sources

Use current stable versions and official vendor/framework guidance.

Primary baselines at creation time (2026-09-26):

- OWASP Application Security Verification Standard (ASVS) 5.0.0
  https://github.com/OWASP/ASVS

- OWASP Top 10:2025
  https://top10.owasp.org/2025/

- OWASP API Security Top 10:2023
  https://api-security.owasp.org/editions/2023/en/0x11-t10/

- OWASP Cheat Sheet Series
  https://cheatsheetseries.owasp.org/

- NIST SP 800-218 Secure Software Development Framework (SSDF) 1.1
  https://csrc.nist.gov/pubs/sp/800/218/final

Relevant OWASP cheat sheets include Authentication, Authorization, Session Management, Input Validation, SQL Injection Prevention, XSS Prevention, CSRF Prevention, SSRF Prevention, File Upload, REST Security, OAuth2, JSON Web Token, Logging, Secrets Management, Secure Code Review, Vulnerable Dependency Management, Software Supply Chain Security, WebSocket Security, XML/XXE, Deserialization, Mass Assignment, Transaction Authorization, and Business Logic Security.

## Maintenance rule
Security guidance evolves. When this skill is used in a long-lived project:
- verify framework-specific recommendations against the current framework/vendor docs;
- periodically update ASVS/OWASP mappings;
- treat deprecated algorithms, package versions, and browser/platform behavior as time-sensitive;
- do not freeze cryptographic parameter values indefinitely inside the skill when the platform provides maintained secure defaults.
