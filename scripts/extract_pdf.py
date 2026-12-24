#!/usr/bin/env python3
"""Extract readable text from a public PDF with PyMuPDF.

Usage:
    python scripts/extract_pdf.py <https-pdf-url> [--max-pages N] [--max-chars N]

Security:
    * Only public http(s) URLs are allowed.
    * Local hostnames, private and loopback addresses, and link-local
      (cloud metadata) addresses are blocked, including after redirects.
    * Downloads are capped at 30 MB and must start with the PDF signature.

Prints one JSON object to stdout:
    {"ok": true, "title": "...", "pageCount": 12, "extractedPages": 12,
     "charCount": 48120, "text": "...", "pages": [{"page": 1, "text": "..."}], "error": null}
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request

MAX_DOWNLOAD_BYTES = 30 * 1024 * 1024
MAX_REDIRECTS = 3
USER_AGENT = "Sagacity/1.0 (academic PDF extraction; PyMuPDF)"
BLOCKED_HOSTNAMES = {
    "localhost",
    "metadata",
    "metadata.google.internal",
}


def failure(message: str) -> dict:
    return {
        "ok": False,
        "title": "",
        "pageCount": 0,
        "extractedPages": 0,
        "charCount": 0,
        "text": "",
        "pages": [],
        "error": message,
    }


def is_public_ip(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_url(source: str) -> urllib.parse.ParseResult:
    parsed = urllib.parse.urlparse(source)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only public http(s) PDF links are supported.")
    if parsed.username or parsed.password:
        raise ValueError("The PDF link must not contain a user name or password.")
    host = (parsed.hostname or "").lower().rstrip(".")
    if not host or host in BLOCKED_HOSTNAMES or host.endswith(".localhost") or host.endswith(".local") or host.endswith(".internal"):
        raise ValueError("The PDF link points to a local address and is blocked.")
    if parsed.port not in (None, 80, 443):
        raise ValueError("The PDF link uses a port that is not allowed.")
    try:
        direct = ipaddress.ip_address(host)
        addresses = [str(direct)]
    except ValueError:
        try:
            infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
        except OSError as exc:
            raise ValueError(f"The PDF link host could not be resolved: {exc}") from exc
        addresses = sorted({info[4][0] for info in infos})
    if not addresses:
        raise ValueError("The PDF link host could not be resolved.")
    if any(not is_public_ip(address) for address in addresses):
        raise ValueError("The PDF link points to a private or local address and is blocked.")
    return parsed


class SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    max_redirections = MAX_REDIRECTS

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001
        validate_url(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def load_pdf_bytes(source: str) -> bytes:
    validate_url(source)
    request = urllib.request.Request(
        source,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/pdf,application/octet-stream;q=0.9,*/*;q=0.5",
        },
    )
    opener = urllib.request.build_opener(SafeRedirectHandler())
    with opener.open(request, timeout=25) as response:
        final_url = response.geturl() or source
        validate_url(final_url)
        declared = response.headers.get("Content-Length")
        if declared and declared.isdigit() and int(declared) > MAX_DOWNLOAD_BYTES:
            raise ValueError("The PDF is larger than the 30 MB extraction limit.")
        data = response.read(MAX_DOWNLOAD_BYTES + 1)
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise ValueError("The PDF is larger than the 30 MB extraction limit.")
    return data


def load_pymupdf():
    try:
        import pymupdf  # type: ignore
        return pymupdf
    except ImportError:  # Older PyMuPDF releases expose the fitz module name.
        try:
            import fitz as pymupdf  # type: ignore
            return pymupdf
        except ImportError as exc:
            raise ValueError("The Python PDF library (PyMuPDF) is not installed. Run: pip install -r requirements.txt") from exc


def extract(source: str, max_pages: int, max_chars: int) -> dict:
    try:
        # Validate the link before anything is downloaded or imported.
        validate_url(source)
        pymupdf = load_pymupdf()
        data = load_pdf_bytes(source)
        if not data.lstrip().startswith(b"%PDF"):
            return failure("The link did not return a PDF file.")
        doc = pymupdf.open(stream=data, filetype="pdf")
        try:
            if doc.needs_pass:
                return failure("The PDF is password protected and cannot be read.")
            total_pages = int(doc.page_count)
            metadata = doc.metadata or {}
            title = str(metadata.get("title") or "").strip()
            pages: list[dict] = []
            collected = 0
            text_parts: list[str] = []
            limit = max(1, min(max_pages, total_pages))
            for index in range(limit):
                page_text = doc.load_page(index).get_text("text") or ""
                page_text = "\n".join(line.rstrip() for line in page_text.splitlines()).strip()
                remaining = max_chars - collected
                if remaining <= 0:
                    break
                if len(page_text) > remaining:
                    page_text = page_text[:remaining].rstrip()
                if page_text:
                    pages.append({"page": index + 1, "text": page_text})
                    text_parts.append(f"[Page {index + 1}]\n{page_text}")
                    collected += len(page_text) + 1
            text = "\n\n".join(text_parts).strip()
            if not text:
                return failure("No selectable text was found. The PDF may be a scanned image.")
            result = failure("")
            result.update(
                {
                    "ok": True,
                    "title": title[:300],
                    "pageCount": total_pages,
                    "extractedPages": len(pages),
                    "charCount": len(text),
                    "text": text,
                    "pages": pages,
                }
            )
            return result
        finally:
            doc.close()
    except urllib.error.HTTPError as exc:
        return failure(f"The PDF link returned HTTP {exc.code}.")
    except urllib.error.URLError as exc:
        return failure(f"Could not reach the PDF link: {exc.reason}.")
    except (ValueError, OSError) as exc:
        return failure(str(exc))
    except Exception as exc:  # noqa: BLE001 - always return structured JSON to the caller.
        return failure(f"PDF extraction failed: {exc}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Extract text from a public PDF with PyMuPDF.")
    parser.add_argument("source", help="Public http(s) PDF URL")
    parser.add_argument("--max-pages", type=int, default=40)
    parser.add_argument("--max-chars", type=int, default=120000)
    args = parser.parse_args()
    result = extract(args.source, args.max_pages, args.max_chars)
    sys.stdout.write(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
