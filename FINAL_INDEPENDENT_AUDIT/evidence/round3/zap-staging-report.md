# ZAP by Checkmarx Scanning Report

ZAP by [Checkmarx](https://checkmarx.com/).


## Summary of Alerts

| Risk Level | Number of Alerts |
| --- | --- |
| High | 0 |
| Medium | 5 |
| Low | 1 |
| Informational | 3 |




## Insights

| Level | Reason | Site | Description | Statistic |
| --- | --- | --- | --- | --- |
| Medium | Exceeded Low |  | Percentage of memory used | 89    |
| Low | Warning |  | ZAP errors logged - see the zap.log file for details | 1    |
| Low | Warning |  | ZAP warnings logged - see the zap.log file for details | 55    |
| Info | Informational | http://127.0.0.1:3100 | Percentage of responses with status code 2xx | 92 % |
| Info | Exceeded Low | http://127.0.0.1:3100 | Percentage of responses with status code 4xx | 7 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type application/javascript | 3 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type application/json | 1 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type application/manifest+json | 2 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type application/xml | 1 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type image/png | 3 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type text/html | 97 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with content type text/plain | 1 % |
| Info | Informational | http://127.0.0.1:3100 | Percentage of endpoints with method GET | 100 % |
| Info | Informational | http://127.0.0.1:3100 | Count of total endpoints | 959    |
| Info | Informational | http://127.0.0.1:3100 | Percentage of slow responses | 1 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of responses with status code 2xx | 93 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of responses with status code 3xx | 1 % |
| Info | Exceeded Low | http://127.0.0.1:3201 | Percentage of responses with status code 4xx | 6 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type application/javascript | 2 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type application/json | 2 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type application/manifest+json | 1 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type application/xml | 2 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type image/png | 1 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type image/svg+xml | 2 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type text/css | 2 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type text/html | 98 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with content type text/plain | 1 % |
| Info | Informational | http://127.0.0.1:3201 | Percentage of endpoints with method GET | 100 % |
| Info | Informational | http://127.0.0.1:3201 | Count of total endpoints | 945    |
| Info | Informational | http://127.0.0.1:3201 | Percentage of slow responses | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of responses with status code 2xx | 93 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of responses with status code 3xx | 1 % |
| Info | Exceeded Low | http://127.0.0.1:3202 | Percentage of responses with status code 4xx | 6 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type application/javascript | 2 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type application/json | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type application/manifest+json | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type application/xml | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type image/png | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type image/svg+xml | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type text/css | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type text/html | 98 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with content type text/plain | 1 % |
| Info | Informational | http://127.0.0.1:3202 | Percentage of endpoints with method GET | 100 % |
| Info | Informational | http://127.0.0.1:3202 | Count of total endpoints | 945    |
| Info | Informational | http://127.0.0.1:3202 | Percentage of slow responses | 1 % |







## Alerts

| Name | Risk Level | Number of Instances |
| --- | --- | --- |
| CSP: Failure to Define Directive with No Fallback | Medium | 1 |
| CSP: Wildcard Directive | Medium | 2 |
| CSP: script-src unsafe-inline | Medium | 2 |
| CSP: style-src unsafe-inline | Medium | 2 |
| Sub Resource Integrity Attribute Missing | Medium | 8 |
| Timestamp Disclosure - Unix | Low | Systemic |
| Information Disclosure - Suspicious Comments | Informational | 12 |
| Modern Web Application | Informational | 8 |
| User Agent Fuzzer | Informational | Systemic |




## Alert Detail



### [ CSP: Failure to Define Directive with No Fallback ](https://www.zaproxy.org/docs/alerts/10055/)



##### Medium (High)

### Description

The Content Security Policy fails to define one of the directives that has no fallback. Missing/excluding them is the same as allowing anything.

* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `The directive(s): form-action is/are among the directives that do not fallback to default-src.`


Instances: 1

### Solution

Ensure that your web server, application server, load balancer, etc. is properly configured to set the Content-Security-Policy header.

### Reference


* [ https://www.w3.org/TR/CSP/ ](https://www.w3.org/TR/CSP/)
* [ https://caniuse.com/#search=content+security+policy ](https://caniuse.com/#search=content+security+policy)
* [ https://content-security-policy.com/ ](https://content-security-policy.com/)
* [ https://github.com/HtmlUnit/htmlunit-csp ](https://github.com/HtmlUnit/htmlunit-csp)
* [ https://web.dev/articles/csp#resource-options ](https://web.dev/articles/csp#resource-options)


#### CWE Id: [ 693 ](https://cwe.mitre.org/data/definitions/693.html)


#### WASC Id: 15

#### Source ID: 3

### [ CSP: Wildcard Directive ](https://www.zaproxy.org/docs/alerts/10055/)



##### Medium (High)

### Description

Content Security Policy (CSP) is an added layer of security that helps to detect and mitigate certain types of attacks. Including (but not limited to) Cross Site Scripting (XSS), and data injection attacks. These attacks are used for everything from data theft to site defacement or distribution of malware. CSP provides a set of standard HTTP headers that allow website owners to declare approved sources of content that browsers should be allowed to load on that page — covered types are JavaScript, CSS, HTML frames, fonts, images and embeddable objects such as Java applets, ActiveX, audio and video files.

* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `The following directives either allow wildcard sources (or ancestors), are not defined, or are overly broadly defined:
script-src, style-src, img-src, connect-src, frame-src, font-src, media-src, manifest-src, worker-src`
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `The following directives either allow wildcard sources (or ancestors), are not defined, or are overly broadly defined:
script-src, style-src, img-src, connect-src, frame-src, font-src, media-src, manifest-src, worker-src`


Instances: 2

### Solution

Ensure that your web server, application server, load balancer, etc. is properly configured to set the Content-Security-Policy header.

### Reference


* [ https://www.w3.org/TR/CSP/ ](https://www.w3.org/TR/CSP/)
* [ https://caniuse.com/#search=content+security+policy ](https://caniuse.com/#search=content+security+policy)
* [ https://content-security-policy.com/ ](https://content-security-policy.com/)
* [ https://github.com/HtmlUnit/htmlunit-csp ](https://github.com/HtmlUnit/htmlunit-csp)
* [ https://web.dev/articles/csp#resource-options ](https://web.dev/articles/csp#resource-options)


#### CWE Id: [ 693 ](https://cwe.mitre.org/data/definitions/693.html)


#### WASC Id: 15

#### Source ID: 3

### [ CSP: script-src unsafe-inline ](https://www.zaproxy.org/docs/alerts/10055/)



##### Medium (High)

### Description

Content Security Policy (CSP) is an added layer of security that helps to detect and mitigate certain types of attacks. Including (but not limited to) Cross Site Scripting (XSS), and data injection attacks. These attacks are used for everything from data theft to site defacement or distribution of malware. CSP provides a set of standard HTTP headers that allow website owners to declare approved sources of content that browsers should be allowed to load on that page — covered types are JavaScript, CSS, HTML frames, fonts, images and embeddable objects such as Java applets, ActiveX, audio and video files.

* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `script-src includes unsafe-inline.`
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `script-src includes unsafe-inline.`


Instances: 2

### Solution

Ensure that your web server, application server, load balancer, etc. is properly configured to set the Content-Security-Policy header.

### Reference


* [ https://www.w3.org/TR/CSP/ ](https://www.w3.org/TR/CSP/)
* [ https://caniuse.com/#search=content+security+policy ](https://caniuse.com/#search=content+security+policy)
* [ https://content-security-policy.com/ ](https://content-security-policy.com/)
* [ https://github.com/HtmlUnit/htmlunit-csp ](https://github.com/HtmlUnit/htmlunit-csp)
* [ https://web.dev/articles/csp#resource-options ](https://web.dev/articles/csp#resource-options)


#### CWE Id: [ 693 ](https://cwe.mitre.org/data/definitions/693.html)


#### WASC Id: 15

#### Source ID: 3

### [ CSP: style-src unsafe-inline ](https://www.zaproxy.org/docs/alerts/10055/)



##### Medium (High)

### Description

Content Security Policy (CSP) is an added layer of security that helps to detect and mitigate certain types of attacks. Including (but not limited to) Cross Site Scripting (XSS), and data injection attacks. These attacks are used for everything from data theft to site defacement or distribution of malware. CSP provides a set of standard HTTP headers that allow website owners to declare approved sources of content that browsers should be allowed to load on that page — covered types are JavaScript, CSS, HTML frames, fonts, images and embeddable objects such as Java applets, ActiveX, audio and video files.

* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `style-src includes unsafe-inline.`
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: `Content-Security-Policy`
  * Attack: ``
  * Evidence: `frame-ancestors 'self'; object-src 'none'; base-uri 'self'`
  * Other Info: `style-src includes unsafe-inline.`


Instances: 2

### Solution

Ensure that your web server, application server, load balancer, etc. is properly configured to set the Content-Security-Policy header.

### Reference


* [ https://www.w3.org/TR/CSP/ ](https://www.w3.org/TR/CSP/)
* [ https://caniuse.com/#search=content+security+policy ](https://caniuse.com/#search=content+security+policy)
* [ https://content-security-policy.com/ ](https://content-security-policy.com/)
* [ https://github.com/HtmlUnit/htmlunit-csp ](https://github.com/HtmlUnit/htmlunit-csp)
* [ https://web.dev/articles/csp#resource-options ](https://web.dev/articles/csp#resource-options)


#### CWE Id: [ 693 ](https://cwe.mitre.org/data/definitions/693.html)


#### WASC Id: 15

#### Source ID: 3

### [ Sub Resource Integrity Attribute Missing ](https://www.zaproxy.org/docs/alerts/90003/)



##### Medium (High)

### Description

The integrity attribute is missing on a script or link tag served by an external server. The integrity tag prevents an attacker who have gained access to this server from injecting a malicious content.

* URL: http://127.0.0.1:3100
  * Node Name: `http://127.0.0.1:3100`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
        rel="stylesheet"
      />`
  * Other Info: ``
* URL: http://127.0.0.1:3100
  * Node Name: `http://127.0.0.1:3100`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
      href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
      rel="stylesheet"
      media="print"
      onload="this.media='all'"
    />`
  * Other Info: ``
* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
        rel="stylesheet"
      />`
  * Other Info: ``
* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
      href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
      rel="stylesheet"
      media="print"
      onload="this.media='all'"
    />`
  * Other Info: ``
* URL: http://127.0.0.1:3201/seller
  * Node Name: `http://127.0.0.1:3201/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
        rel="stylesheet"
      />`
  * Other Info: ``
* URL: http://127.0.0.1:3201/seller
  * Node Name: `http://127.0.0.1:3201/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
      href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
      rel="stylesheet"
      media="print"
      onload="this.media='all'"
    />`
  * Other Info: ``
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
        rel="stylesheet"
      />`
  * Other Info: ``
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<link
      href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
      rel="stylesheet"
      media="print"
      onload="this.media='all'"
    />`
  * Other Info: ``


Instances: 8

### Solution

Provide a valid integrity attribute to the tag.

### Reference


* [ https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Subresource_Integrity ](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Subresource_Integrity)


#### CWE Id: [ 345 ](https://cwe.mitre.org/data/definitions/345.html)


#### WASC Id: 15

#### Source ID: 3

### [ Timestamp Disclosure - Unix ](https://www.zaproxy.org/docs/alerts/10096/)



##### Low (Low)

### Description

A timestamp was disclosed by the application/web server. - Unix

* URL: http://127.0.0.1:3201/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3201/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1732584193`
  * Other Info: `1732584193, which evaluates to: 2024-11-25 17:23:13.`
* URL: http://127.0.0.1:3201/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3201/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1735328473`
  * Other Info: `1735328473, which evaluates to: 2024-12-27 11:41:13.`
* URL: http://127.0.0.1:3201/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3201/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1770035416`
  * Other Info: `1770035416, which evaluates to: 2026-02-02 04:30:16.`
* URL: http://127.0.0.1:3201/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3201/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1804603682`
  * Other Info: `1804603682, which evaluates to: 2027-03-09 06:48:02.`
* URL: http://127.0.0.1:3201/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3201/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1839030562`
  * Other Info: `1839030562, which evaluates to: 2028-04-10 18:49:22.`
* URL: http://127.0.0.1:3202/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3202/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1732584193`
  * Other Info: `1732584193, which evaluates to: 2024-11-25 17:23:13.`
* URL: http://127.0.0.1:3202/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3202/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1735328473`
  * Other Info: `1735328473, which evaluates to: 2024-12-27 11:41:13.`
* URL: http://127.0.0.1:3202/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3202/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1770035416`
  * Other Info: `1770035416, which evaluates to: 2026-02-02 04:30:16.`
* URL: http://127.0.0.1:3202/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3202/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1804603682`
  * Other Info: `1804603682, which evaluates to: 2027-03-09 06:48:02.`
* URL: http://127.0.0.1:3202/assets/search-w7TIA0g-.js
  * Node Name: `http://127.0.0.1:3202/assets/search-w7TIA0g-.js`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `1839030562`
  * Other Info: `1839030562, which evaluates to: 2028-04-10 18:49:22.`

Instances: Systemic


### Solution

Manually confirm that the timestamp data is not sensitive, and that the data cannot be aggregated to disclose exploitable patterns.

### Reference


* [ https://cwe.mitre.org/data/definitions/200.html ](https://cwe.mitre.org/data/definitions/200.html)


#### CWE Id: [ 497 ](https://cwe.mitre.org/data/definitions/497.html)


#### WASC Id: 13

#### Source ID: 3

### [ Information Disclosure - Suspicious Comments ](https://www.zaproxy.org/docs/alerts/10027/)



##### Informational (Medium)

### Description

The response appears to contain suspicious comments which may help an attacker.

* URL: http://127.0.0.1:3100
  * Node Name: `http://127.0.0.1:3100`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `design files loaded later.
         2. Brows`
  * Other Info: `The following pattern was used: \bLATER\b and was detected in likely comment: "<!-- Old browsers (e.g. the Chrome an old phone came with):
         1. Chrome 61-98 does not understand "@layer" in the design", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3100
  * Node Name: `http://127.0.0.1:3100`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `ilter console.error from triggering UI overl`
  * Other Info: `The following pattern was used: \bFROM\b and was detected in likely comment: "// Filter console.error from triggering UI overlay on expected dev HMR closure", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `design files loaded later.
         2. Brows`
  * Other Info: `The following pattern was used: \bLATER\b and was detected in likely comment: "<!-- Old browsers (e.g. the Chrome an old phone came with):
         1. Chrome 61-98 does not understand "@layer" in the design", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `ilter console.error from triggering UI overl`
  * Other Info: `The following pattern was used: \bFROM\b and was detected in likely comment: "// Filter console.error from triggering UI overlay on expected dev HMR closure", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3100/seller
  * Node Name: `http://127.0.0.1:3100/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `design files loaded later.
         2. Brows`
  * Other Info: `The following pattern was used: \bLATER\b and was detected in likely comment: "<!-- Old browsers (e.g. the Chrome an old phone came with):
         1. Chrome 61-98 does not understand "@layer" in the design", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3100/seller
  * Node Name: `http://127.0.0.1:3100/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `ilter console.error from triggering UI overl`
  * Other Info: `The following pattern was used: \bFROM\b and was detected in likely comment: "// Filter console.error from triggering UI overlay on expected dev HMR closure", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3201/admin
  * Node Name: `http://127.0.0.1:3201/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `design files loaded later.
         2. Brows`
  * Other Info: `The following pattern was used: \bLATER\b and was detected in likely comment: "<!-- Old browsers (e.g. the Chrome an old phone came with):
         1. Chrome 61-98 does not understand "@layer" in the design", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3201/admin
  * Node Name: `http://127.0.0.1:3201/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `ilter console.error from triggering UI overl`
  * Other Info: `The following pattern was used: \bFROM\b and was detected in likely comment: "// Filter console.error from triggering UI overlay on expected dev HMR closure", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3201/seller
  * Node Name: `http://127.0.0.1:3201/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `design files loaded later.
         2. Brows`
  * Other Info: `The following pattern was used: \bLATER\b and was detected in likely comment: "<!-- Old browsers (e.g. the Chrome an old phone came with):
         1. Chrome 61-98 does not understand "@layer" in the design", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3201/seller
  * Node Name: `http://127.0.0.1:3201/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `ilter console.error from triggering UI overl`
  * Other Info: `The following pattern was used: \bFROM\b and was detected in likely comment: "// Filter console.error from triggering UI overlay on expected dev HMR closure", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `design files loaded later.
         2. Brows`
  * Other Info: `The following pattern was used: \bLATER\b and was detected in likely comment: "<!-- Old browsers (e.g. the Chrome an old phone came with):
         1. Chrome 61-98 does not understand "@layer" in the design", see evidence field for the suspicious comment/snippet.`
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `ilter console.error from triggering UI overl`
  * Other Info: `The following pattern was used: \bFROM\b and was detected in likely comment: "// Filter console.error from triggering UI overlay on expected dev HMR closure", see evidence field for the suspicious comment/snippet.`


Instances: 12

### Solution

Remove all comments that return information that may help an attacker and fix any underlying problems they refer to.

### Reference



#### CWE Id: [ 615 ](https://cwe.mitre.org/data/definitions/615.html)


#### WASC Id: 13

#### Source ID: 3

### [ Modern Web Application ](https://www.zaproxy.org/docs/alerts/10109/)



##### Informational (Medium)

### Description

The application appears to be a modern web application. If you need to explore it automatically then the Client Spider may well be more effective than the standard one.

* URL: http://127.0.0.1:3100
  * Node Name: `http://127.0.0.1:3100`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<noscript>
      <link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
        rel="stylesheet"
      />
    </noscript>`
  * Other Info: `A noScript tag has been found, which is an indication that the application works differently with JavaScript enabled compared to when it is not.`
* URL: http://127.0.0.1:3100/
  * Node Name: `http://127.0.0.1:3100/`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<noscript>
      <link
        href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,400&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Montserrat:wght@700;800&display=swap"
        rel="stylesheet"
      />
    </noscript>`
  * Other Info: `A noScript tag has been found, which is an indication that the application works differently with JavaScript enabled compared to when it is not.`
* URL: http://127.0.0.1:3100/admin
  * Node Name: `http://127.0.0.1:3100/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<script>
      (function () {
        var w = window;
        try { if (typeof globalThis === 'undefined') w.globalThis = w; } catch (e) {}
        if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
        if (!Promise.allSettled) Promise.allSettled = function (list) {
          return Promise.all(Array.prototype.map.call(list, function (p) {
            return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
              function (r) { return { status: 'rejected', reason: r }; });
          }));
        };
        function def(o, n, f) { if (!o[n]) try { Object.defineProperty(o, n, { value: f, configurable: true, writable: true }); } catch (e) {} }
        def(Array.prototype, 'flat', function (d) {
          d = d === undefined ? 1 : d;
          return Array.prototype.reduce.call(this, function (a, v) {
            return a.concat(Array.isArray(v) && d > 0 ? v.flat(d - 1) : [v]);
          }, []);
        });
        def(Array.prototype, 'flatMap', function (f, t) { return Array.prototype.map.call(this, f, t).flat(); });
        def(Array.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; });
        def(String.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n) || undefined; });
        def(String.prototype, 'replaceAll', function (a, b) {
          if (a instanceof RegExp) return this.replace(a, b);
          return this.split(a).join(typeof b === 'function' ? b(a) : b);
        });
        def(String.prototype, 'trimStart', String.prototype.trimLeft);
        def(String.prototype, 'trimEnd', String.prototype.trimRight);
        def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
        def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });

        // Errors before the store has started are sent to the server (.private/client-errors.log)
        w.__anokhaErrors = [];
        function report(kind, msg) {
          try {
            var data = JSON.stringify({ kind: kind, msg: String(msg).slice(0, 1500), ua: navigator.userAgent, page: location.pathname + location.hash });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-error', data);
            else { var x = new XMLHttpRequest(); x.open('POST', '/api/client-error'); x.send(data); }
          } catch (e) {}
        }
        w.__anokhaReport = report;
        // The installed app (home-screen icon) says that it started, to see whether its page runs at all
        try {
          if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent)) {
            report('app-start', 'installed app started');
          }
        } catch (e) {}
        // A new version was put live while this page was open (or an old copy of the page was shown): its
        // script files are gone. Load the page again once, at once, instead of staying blank.
        function reloadOnce() {
          try {
            var last = Number(sessionStorage.getItem('anokhaReloadAt') || 0);
            if (Date.now() - last < 30000) return false;
            sessionStorage.setItem('anokhaReloadAt', String(Date.now()));
          } catch (e) {}
          location.reload();
          return true;
        }
        w.addEventListener('vite:preloadError', function (e) {
          if (reloadOnce() && e && e.preventDefault) e.preventDefault();
        });
        w.addEventListener('error', function (e) {
          var src = e && e.target && (e.target.src || e.target.href);
          if (src && /\/assets\//.test(src) && reloadOnce()) return;
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var m = (e && (e.message || (e.error && e.error.message))) || (e && e.target && e.target.src ? 'failed to load ' + e.target.src : 'error');
          if (e && e.filename) m += ' @ ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno;
          w.__anokhaErrors.push(m);
          report('error', m);
        }, true);
        w.addEventListener('unhandledrejection', function (e) {
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var r = e && e.reason;
          var m = 'promise: ' + ((r && (r.stack || r.message)) || r);
          w.__anokhaErrors.push(m);
          report('promise', m);
        });
      })();
    </script>`
  * Other Info: `No links have been found while there are scripts, which is an indication that this is a modern web application.`
* URL: http://127.0.0.1:3100/seller
  * Node Name: `http://127.0.0.1:3100/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<script>
      (function () {
        var w = window;
        try { if (typeof globalThis === 'undefined') w.globalThis = w; } catch (e) {}
        if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
        if (!Promise.allSettled) Promise.allSettled = function (list) {
          return Promise.all(Array.prototype.map.call(list, function (p) {
            return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
              function (r) { return { status: 'rejected', reason: r }; });
          }));
        };
        function def(o, n, f) { if (!o[n]) try { Object.defineProperty(o, n, { value: f, configurable: true, writable: true }); } catch (e) {} }
        def(Array.prototype, 'flat', function (d) {
          d = d === undefined ? 1 : d;
          return Array.prototype.reduce.call(this, function (a, v) {
            return a.concat(Array.isArray(v) && d > 0 ? v.flat(d - 1) : [v]);
          }, []);
        });
        def(Array.prototype, 'flatMap', function (f, t) { return Array.prototype.map.call(this, f, t).flat(); });
        def(Array.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; });
        def(String.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n) || undefined; });
        def(String.prototype, 'replaceAll', function (a, b) {
          if (a instanceof RegExp) return this.replace(a, b);
          return this.split(a).join(typeof b === 'function' ? b(a) : b);
        });
        def(String.prototype, 'trimStart', String.prototype.trimLeft);
        def(String.prototype, 'trimEnd', String.prototype.trimRight);
        def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
        def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });

        // Errors before the store has started are sent to the server (.private/client-errors.log)
        w.__anokhaErrors = [];
        function report(kind, msg) {
          try {
            var data = JSON.stringify({ kind: kind, msg: String(msg).slice(0, 1500), ua: navigator.userAgent, page: location.pathname + location.hash });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-error', data);
            else { var x = new XMLHttpRequest(); x.open('POST', '/api/client-error'); x.send(data); }
          } catch (e) {}
        }
        w.__anokhaReport = report;
        // The installed app (home-screen icon) says that it started, to see whether its page runs at all
        try {
          if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent)) {
            report('app-start', 'installed app started');
          }
        } catch (e) {}
        // A new version was put live while this page was open (or an old copy of the page was shown): its
        // script files are gone. Load the page again once, at once, instead of staying blank.
        function reloadOnce() {
          try {
            var last = Number(sessionStorage.getItem('anokhaReloadAt') || 0);
            if (Date.now() - last < 30000) return false;
            sessionStorage.setItem('anokhaReloadAt', String(Date.now()));
          } catch (e) {}
          location.reload();
          return true;
        }
        w.addEventListener('vite:preloadError', function (e) {
          if (reloadOnce() && e && e.preventDefault) e.preventDefault();
        });
        w.addEventListener('error', function (e) {
          var src = e && e.target && (e.target.src || e.target.href);
          if (src && /\/assets\//.test(src) && reloadOnce()) return;
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var m = (e && (e.message || (e.error && e.error.message))) || (e && e.target && e.target.src ? 'failed to load ' + e.target.src : 'error');
          if (e && e.filename) m += ' @ ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno;
          w.__anokhaErrors.push(m);
          report('error', m);
        }, true);
        w.addEventListener('unhandledrejection', function (e) {
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var r = e && e.reason;
          var m = 'promise: ' + ((r && (r.stack || r.message)) || r);
          w.__anokhaErrors.push(m);
          report('promise', m);
        });
      })();
    </script>`
  * Other Info: `No links have been found while there are scripts, which is an indication that this is a modern web application.`
* URL: http://127.0.0.1:3201/admin
  * Node Name: `http://127.0.0.1:3201/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<script>
      (function () {
        var w = window;
        try { if (typeof globalThis === 'undefined') w.globalThis = w; } catch (e) {}
        if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
        if (!Promise.allSettled) Promise.allSettled = function (list) {
          return Promise.all(Array.prototype.map.call(list, function (p) {
            return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
              function (r) { return { status: 'rejected', reason: r }; });
          }));
        };
        function def(o, n, f) { if (!o[n]) try { Object.defineProperty(o, n, { value: f, configurable: true, writable: true }); } catch (e) {} }
        def(Array.prototype, 'flat', function (d) {
          d = d === undefined ? 1 : d;
          return Array.prototype.reduce.call(this, function (a, v) {
            return a.concat(Array.isArray(v) && d > 0 ? v.flat(d - 1) : [v]);
          }, []);
        });
        def(Array.prototype, 'flatMap', function (f, t) { return Array.prototype.map.call(this, f, t).flat(); });
        def(Array.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; });
        def(String.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n) || undefined; });
        def(String.prototype, 'replaceAll', function (a, b) {
          if (a instanceof RegExp) return this.replace(a, b);
          return this.split(a).join(typeof b === 'function' ? b(a) : b);
        });
        def(String.prototype, 'trimStart', String.prototype.trimLeft);
        def(String.prototype, 'trimEnd', String.prototype.trimRight);
        def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
        def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });

        // Errors before the store has started are sent to the server (.private/client-errors.log)
        w.__anokhaErrors = [];
        function report(kind, msg) {
          try {
            var data = JSON.stringify({ kind: kind, msg: String(msg).slice(0, 1500), ua: navigator.userAgent, page: location.pathname + location.hash });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-error', data);
            else { var x = new XMLHttpRequest(); x.open('POST', '/api/client-error'); x.send(data); }
          } catch (e) {}
        }
        w.__anokhaReport = report;
        // The installed app (home-screen icon) says that it started, to see whether its page runs at all
        try {
          if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent)) {
            report('app-start', 'installed app started');
          }
        } catch (e) {}
        // A new version was put live while this page was open (or an old copy of the page was shown): its
        // script files are gone. Load the page again once, at once, instead of staying blank.
        function reloadOnce() {
          try {
            var last = Number(sessionStorage.getItem('anokhaReloadAt') || 0);
            if (Date.now() - last < 30000) return false;
            sessionStorage.setItem('anokhaReloadAt', String(Date.now()));
          } catch (e) {}
          location.reload();
          return true;
        }
        w.addEventListener('vite:preloadError', function (e) {
          if (reloadOnce() && e && e.preventDefault) e.preventDefault();
        });
        w.addEventListener('error', function (e) {
          var src = e && e.target && (e.target.src || e.target.href);
          if (src && /\/assets\//.test(src) && reloadOnce()) return;
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var m = (e && (e.message || (e.error && e.error.message))) || (e && e.target && e.target.src ? 'failed to load ' + e.target.src : 'error');
          if (e && e.filename) m += ' @ ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno;
          w.__anokhaErrors.push(m);
          report('error', m);
        }, true);
        w.addEventListener('unhandledrejection', function (e) {
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var r = e && e.reason;
          var m = 'promise: ' + ((r && (r.stack || r.message)) || r);
          w.__anokhaErrors.push(m);
          report('promise', m);
        });
      })();
    </script>`
  * Other Info: `No links have been found while there are scripts, which is an indication that this is a modern web application.`
* URL: http://127.0.0.1:3201/seller
  * Node Name: `http://127.0.0.1:3201/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<script>
      (function () {
        var w = window;
        try { if (typeof globalThis === 'undefined') w.globalThis = w; } catch (e) {}
        if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
        if (!Promise.allSettled) Promise.allSettled = function (list) {
          return Promise.all(Array.prototype.map.call(list, function (p) {
            return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
              function (r) { return { status: 'rejected', reason: r }; });
          }));
        };
        function def(o, n, f) { if (!o[n]) try { Object.defineProperty(o, n, { value: f, configurable: true, writable: true }); } catch (e) {} }
        def(Array.prototype, 'flat', function (d) {
          d = d === undefined ? 1 : d;
          return Array.prototype.reduce.call(this, function (a, v) {
            return a.concat(Array.isArray(v) && d > 0 ? v.flat(d - 1) : [v]);
          }, []);
        });
        def(Array.prototype, 'flatMap', function (f, t) { return Array.prototype.map.call(this, f, t).flat(); });
        def(Array.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; });
        def(String.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n) || undefined; });
        def(String.prototype, 'replaceAll', function (a, b) {
          if (a instanceof RegExp) return this.replace(a, b);
          return this.split(a).join(typeof b === 'function' ? b(a) : b);
        });
        def(String.prototype, 'trimStart', String.prototype.trimLeft);
        def(String.prototype, 'trimEnd', String.prototype.trimRight);
        def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
        def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });

        // Errors before the store has started are sent to the server (.private/client-errors.log)
        w.__anokhaErrors = [];
        function report(kind, msg) {
          try {
            var data = JSON.stringify({ kind: kind, msg: String(msg).slice(0, 1500), ua: navigator.userAgent, page: location.pathname + location.hash });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-error', data);
            else { var x = new XMLHttpRequest(); x.open('POST', '/api/client-error'); x.send(data); }
          } catch (e) {}
        }
        w.__anokhaReport = report;
        // The installed app (home-screen icon) says that it started, to see whether its page runs at all
        try {
          if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent)) {
            report('app-start', 'installed app started');
          }
        } catch (e) {}
        // A new version was put live while this page was open (or an old copy of the page was shown): its
        // script files are gone. Load the page again once, at once, instead of staying blank.
        function reloadOnce() {
          try {
            var last = Number(sessionStorage.getItem('anokhaReloadAt') || 0);
            if (Date.now() - last < 30000) return false;
            sessionStorage.setItem('anokhaReloadAt', String(Date.now()));
          } catch (e) {}
          location.reload();
          return true;
        }
        w.addEventListener('vite:preloadError', function (e) {
          if (reloadOnce() && e && e.preventDefault) e.preventDefault();
        });
        w.addEventListener('error', function (e) {
          var src = e && e.target && (e.target.src || e.target.href);
          if (src && /\/assets\//.test(src) && reloadOnce()) return;
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var m = (e && (e.message || (e.error && e.error.message))) || (e && e.target && e.target.src ? 'failed to load ' + e.target.src : 'error');
          if (e && e.filename) m += ' @ ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno;
          w.__anokhaErrors.push(m);
          report('error', m);
        }, true);
        w.addEventListener('unhandledrejection', function (e) {
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var r = e && e.reason;
          var m = 'promise: ' + ((r && (r.stack || r.message)) || r);
          w.__anokhaErrors.push(m);
          report('promise', m);
        });
      })();
    </script>`
  * Other Info: `No links have been found while there are scripts, which is an indication that this is a modern web application.`
* URL: http://127.0.0.1:3202/admin
  * Node Name: `http://127.0.0.1:3202/admin`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<script>
      (function () {
        var w = window;
        try { if (typeof globalThis === 'undefined') w.globalThis = w; } catch (e) {}
        if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
        if (!Promise.allSettled) Promise.allSettled = function (list) {
          return Promise.all(Array.prototype.map.call(list, function (p) {
            return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
              function (r) { return { status: 'rejected', reason: r }; });
          }));
        };
        function def(o, n, f) { if (!o[n]) try { Object.defineProperty(o, n, { value: f, configurable: true, writable: true }); } catch (e) {} }
        def(Array.prototype, 'flat', function (d) {
          d = d === undefined ? 1 : d;
          return Array.prototype.reduce.call(this, function (a, v) {
            return a.concat(Array.isArray(v) && d > 0 ? v.flat(d - 1) : [v]);
          }, []);
        });
        def(Array.prototype, 'flatMap', function (f, t) { return Array.prototype.map.call(this, f, t).flat(); });
        def(Array.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; });
        def(String.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n) || undefined; });
        def(String.prototype, 'replaceAll', function (a, b) {
          if (a instanceof RegExp) return this.replace(a, b);
          return this.split(a).join(typeof b === 'function' ? b(a) : b);
        });
        def(String.prototype, 'trimStart', String.prototype.trimLeft);
        def(String.prototype, 'trimEnd', String.prototype.trimRight);
        def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
        def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });

        // Errors before the store has started are sent to the server (.private/client-errors.log)
        w.__anokhaErrors = [];
        function report(kind, msg) {
          try {
            var data = JSON.stringify({ kind: kind, msg: String(msg).slice(0, 1500), ua: navigator.userAgent, page: location.pathname + location.hash });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-error', data);
            else { var x = new XMLHttpRequest(); x.open('POST', '/api/client-error'); x.send(data); }
          } catch (e) {}
        }
        w.__anokhaReport = report;
        // The installed app (home-screen icon) says that it started, to see whether its page runs at all
        try {
          if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent)) {
            report('app-start', 'installed app started');
          }
        } catch (e) {}
        // A new version was put live while this page was open (or an old copy of the page was shown): its
        // script files are gone. Load the page again once, at once, instead of staying blank.
        function reloadOnce() {
          try {
            var last = Number(sessionStorage.getItem('anokhaReloadAt') || 0);
            if (Date.now() - last < 30000) return false;
            sessionStorage.setItem('anokhaReloadAt', String(Date.now()));
          } catch (e) {}
          location.reload();
          return true;
        }
        w.addEventListener('vite:preloadError', function (e) {
          if (reloadOnce() && e && e.preventDefault) e.preventDefault();
        });
        w.addEventListener('error', function (e) {
          var src = e && e.target && (e.target.src || e.target.href);
          if (src && /\/assets\//.test(src) && reloadOnce()) return;
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var m = (e && (e.message || (e.error && e.error.message))) || (e && e.target && e.target.src ? 'failed to load ' + e.target.src : 'error');
          if (e && e.filename) m += ' @ ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno;
          w.__anokhaErrors.push(m);
          report('error', m);
        }, true);
        w.addEventListener('unhandledrejection', function (e) {
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var r = e && e.reason;
          var m = 'promise: ' + ((r && (r.stack || r.message)) || r);
          w.__anokhaErrors.push(m);
          report('promise', m);
        });
      })();
    </script>`
  * Other Info: `No links have been found while there are scripts, which is an indication that this is a modern web application.`
* URL: http://127.0.0.1:3202/seller
  * Node Name: `http://127.0.0.1:3202/seller`
  * Method: `GET`
  * Parameter: ``
  * Attack: ``
  * Evidence: `<script>
      (function () {
        var w = window;
        try { if (typeof globalThis === 'undefined') w.globalThis = w; } catch (e) {}
        if (!w.queueMicrotask) w.queueMicrotask = function (f) { Promise.resolve().then(f); };
        if (!Promise.allSettled) Promise.allSettled = function (list) {
          return Promise.all(Array.prototype.map.call(list, function (p) {
            return Promise.resolve(p).then(function (v) { return { status: 'fulfilled', value: v }; },
              function (r) { return { status: 'rejected', reason: r }; });
          }));
        };
        function def(o, n, f) { if (!o[n]) try { Object.defineProperty(o, n, { value: f, configurable: true, writable: true }); } catch (e) {} }
        def(Array.prototype, 'flat', function (d) {
          d = d === undefined ? 1 : d;
          return Array.prototype.reduce.call(this, function (a, v) {
            return a.concat(Array.isArray(v) && d > 0 ? v.flat(d - 1) : [v]);
          }, []);
        });
        def(Array.prototype, 'flatMap', function (f, t) { return Array.prototype.map.call(this, f, t).flat(); });
        def(Array.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this[n]; });
        def(String.prototype, 'at', function (n) { n = Math.trunc(n) || 0; if (n < 0) n += this.length; return this.charAt(n) || undefined; });
        def(String.prototype, 'replaceAll', function (a, b) {
          if (a instanceof RegExp) return this.replace(a, b);
          return this.split(a).join(typeof b === 'function' ? b(a) : b);
        });
        def(String.prototype, 'trimStart', String.prototype.trimLeft);
        def(String.prototype, 'trimEnd', String.prototype.trimRight);
        def(Object, 'fromEntries', function (it) { var o = {}; Array.from(it).forEach(function (p) { o[p[0]] = p[1]; }); return o; });
        def(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });

        // Errors before the store has started are sent to the server (.private/client-errors.log)
        w.__anokhaErrors = [];
        function report(kind, msg) {
          try {
            var data = JSON.stringify({ kind: kind, msg: String(msg).slice(0, 1500), ua: navigator.userAgent, page: location.pathname + location.hash });
            if (navigator.sendBeacon) navigator.sendBeacon('/api/client-error', data);
            else { var x = new XMLHttpRequest(); x.open('POST', '/api/client-error'); x.send(data); }
          } catch (e) {}
        }
        w.__anokhaReport = report;
        // The installed app (home-screen icon) says that it started, to see whether its page runs at all
        try {
          if (w.matchMedia && w.matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent)) {
            report('app-start', 'installed app started');
          }
        } catch (e) {}
        // A new version was put live while this page was open (or an old copy of the page was shown): its
        // script files are gone. Load the page again once, at once, instead of staying blank.
        function reloadOnce() {
          try {
            var last = Number(sessionStorage.getItem('anokhaReloadAt') || 0);
            if (Date.now() - last < 30000) return false;
            sessionStorage.setItem('anokhaReloadAt', String(Date.now()));
          } catch (e) {}
          location.reload();
          return true;
        }
        w.addEventListener('vite:preloadError', function (e) {
          if (reloadOnce() && e && e.preventDefault) e.preventDefault();
        });
        w.addEventListener('error', function (e) {
          var src = e && e.target && (e.target.src || e.target.href);
          if (src && /\/assets\//.test(src) && reloadOnce()) return;
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var m = (e && (e.message || (e.error && e.error.message))) || (e && e.target && e.target.src ? 'failed to load ' + e.target.src : 'error');
          if (e && e.filename) m += ' @ ' + e.filename.split('/').pop() + ':' + e.lineno + ':' + e.colno;
          w.__anokhaErrors.push(m);
          report('error', m);
        }, true);
        w.addEventListener('unhandledrejection', function (e) {
          var root = document.getElementById('root');
          if (root && root.firstChild) return;
          var r = e && e.reason;
          var m = 'promise: ' + ((r && (r.stack || r.message)) || r);
          w.__anokhaErrors.push(m);
          report('promise', m);
        });
      })();
    </script>`
  * Other Info: `No links have been found while there are scripts, which is an indication that this is a modern web application.`


Instances: 8

### Solution

This is an informational alert and so no changes are required.

### Reference




#### Source ID: 3

### [ User Agent Fuzzer ](https://www.zaproxy.org/docs/alerts/10104/)



##### Informational (Medium)

### Description

Check for differences in response based on fuzzed User Agent (eg. mobile sites, access as a Search Engine Crawler). Compares the response statuscode and the hashcode of the response body with the original response.

* URL: http://127.0.0.1:3100/api/orders/track%3ForderNumber=ORD-000000&phone=03000000000
  * Node Name: `http://127.0.0.1:3100/api/orders/track (orderNumber,phone)`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 6.0; Windows NT 5.1)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3100/api/orders/track%3ForderNumber=ORD-000000&phone=03000000000
  * Node Name: `http://127.0.0.1:3100/api/orders/track (orderNumber,phone)`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3100/api/orders/track%3ForderNumber=ORD-000000&phone=03000000000
  * Node Name: `http://127.0.0.1:3100/api/orders/track (orderNumber,phone)`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3201
  * Node Name: `http://127.0.0.1:3201`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3201
  * Node Name: `http://127.0.0.1:3201`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3201/
  * Node Name: `http://127.0.0.1:3201/`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3202
  * Node Name: `http://127.0.0.1:3202`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 7.0; Windows NT 6.0)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3202
  * Node Name: `http://127.0.0.1:3202`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1)`
  * Evidence: ``
  * Other Info: ``
* URL: http://127.0.0.1:3202/
  * Node Name: `http://127.0.0.1:3202/`
  * Method: `GET`
  * Parameter: `Header User-Agent`
  * Attack: `Mozilla/4.0 (compatible; MSIE 8.0; Windows NT 6.1)`
  * Evidence: ``
  * Other Info: ``

Instances: Systemic


### Solution



### Reference


* [ https://owasp.org/www-project-web-security-testing-guide/ ](https://owasp.org/www-project-web-security-testing-guide/)



#### Source ID: 1


