#!/usr/bin/env python3
"""Encode or decode a string using URL percent-encoding."""

import argparse
import sys
from urllib.parse import quote, unquote


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("encode", "decode"))
    parser.add_argument(
        "string", nargs="?", help="String to encode or decode (default: read stdin)"
    )
    args = parser.parse_args()
    value = args.string
    if value is None:
        if sys.stdin.isatty():
            # readline reads outside the terminal's canonical line buffer,
            # which can fill up before Enter on long percent-encoded URLs.
            import readline

            print("Paste input, then press Enter and Ctrl-D:", file=sys.stderr)
            lines = []
            while True:
                try:
                    lines.append(input() + "\n")
                except EOFError:
                    break
            value = "".join(lines)
        else:
            value = sys.stdin.read()

    print("\nResult:\n")

    if args.action == "encode":
        if value.lower().startswith("command:"):
            command, separator, query = value.partition("?")
            print(command + separator + quote(query, safe=""))
        else:
            print(quote(value, safe=""))
    else:
        print(unquote(value))


if __name__ == "__main__":
    main()
