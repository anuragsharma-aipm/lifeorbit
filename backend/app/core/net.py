"""Fetching addresses that a user typed in, without letting them reach the server's own network."""

import ipaddress
import os
import socket
from urllib.parse import urljoin, urlsplit

import httpx

from .errors import ApiError

MAX_BYTES = 5_000_000


def _addresses(host: str, port: int) -> list[str]:
    try:
        return list({str(i[4][0]) for i in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)})
    except socket.gaierror:
        return []


def is_private_host(host: str) -> bool:
    """True when a host is on this machine or the local network, so data sent to it does not leave the owner's control."""
    if host in ("localhost", "host.docker.internal"):
        return True
    addresses = _addresses(host, 443)
    return bool(addresses) and all(not ipaddress.ip_address(a).is_global for a in addresses)


def check_url(url: str, *, allow_private: bool = False) -> tuple[str, str | None]:
    """Returns (host, address to connect to). The address is None when an outbound proxy does the lookup instead."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname or parts.username:
        raise ApiError(422, "bad_url")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        literal = ipaddress.ip_address(parts.hostname)
        if not literal.is_global and not allow_private:
            raise ApiError(422, "private_address")
    except ValueError:
        pass
    addresses = _addresses(parts.hostname, port)
    if not allow_private and (parts.hostname == "localhost" or any(not ipaddress.ip_address(a).is_global for a in addresses)):
        raise ApiError(422, "private_address")
    if not addresses:
        if os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"):
            return parts.hostname, None
        raise ApiError(422, "host_not_found")
    return parts.hostname, addresses[0]


def safe_get(url: str, *, allow_private: bool = False, accept: str = "*/*") -> bytes:
    """GET with a size limit. Every redirect is checked again, and the checked address is the one connected to."""
    proxied = bool(os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy"))
    with httpx.Client(timeout=15, follow_redirects=False, trust_env=proxied) as client:
        for _ in range(5):
            host, address = check_url(url, allow_private=allow_private)
            parts = urlsplit(url)
            headers = {"User-Agent": "LifeOrbit (self-hosted feed reader)", "Accept": accept}
            target, ext = url, {}
            if address and not proxied:
                # Connect to the address that was checked, so DNS cannot change between the check and the request.
                literal = f"[{address}]" if ":" in address else address
                netloc = f"{literal}:{parts.port}" if parts.port else literal
                target = parts._replace(netloc=netloc).geturl()
                headers["Host"] = parts.netloc
                ext = {"sni_hostname": host}
            with client.stream("GET", target, headers=headers, extensions=ext) as r:
                if r.is_redirect:
                    url = urljoin(url, r.headers.get("location", ""))
                    continue
                if r.status_code != 200:
                    raise ApiError(502, "source_error", status=r.status_code)
                body = bytearray()
                for chunk in r.iter_bytes():
                    body += chunk
                    if len(body) > MAX_BYTES:
                        raise ApiError(502, "source_too_large")
                return bytes(body)
    raise ApiError(502, "too_many_redirects")
