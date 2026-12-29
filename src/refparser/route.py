"""Reads the model references of a DSL text that holds one ROUTE with PRIORITY and MODEL.

Written from the lexer rules of the Go package `pkg/dsl`, for the audit alone. It shares no code with the harness, so that
the audit does not trust the Go parser's answers blindly. `read` returns a list of dictionaries, or None for a refused text.
"""
import re

TOKEN = re.compile(r"""(?P<skip>\#[^\n]*|\s+)|(?P<float>[+-]?[0-9]+\.[0-9]+)|(?P<int>[+-]?[0-9]+)|(?P<string>"(?:[^"\\]|\\[^\n])*")
|(?P<ident>[a-zA-Z_][a-zA-Z0-9_\-./]*)|(?P<mark>[{}()\[\]:,>=])""", re.X | re.A)
SIMPLE = {"a": 7, "b": 8, "f": 12, "n": 10, "r": 13, "t": 9, "v": 11, "\\": 92, '"': 34}
KEYS = {"reasoning": "bool", "effort": "string", "mode": "string", "reasoning_description": "string", "lora": "string", "param_size": "string", "weight": "number", "rung": "int"}
NAMES = {"reasoning_description": "reasoningDescription", "param_size": "paramSize"}


class Refused(Exception):
    pass


def unquote(literal):
    """Go's strconv.Unquote. A literal that it refuses stands for its own characters, as in the Go package."""
    body, out, i = literal[1:-1], bytearray(), 0
    if "\n" in body:
        return body
    while i < len(body):
        if body[i] != "\\":
            out += body[i].encode(); i += 1; continue
        c = body[i + 1]
        if c in SIMPLE:
            out.append(SIMPLE[c]); i += 2; continue
        size, base = {"x": (2, 16), "u": (4, 16), "U": (8, 16)}.get(c, (3, 8))
        digits = body[i + 2:i + 2 + size] if base == 16 else body[i + 1:i + 4]
        if len(digits) != size or not re.fullmatch("[0-9a-fA-F]+" if base == 16 else "[0-7]+", digits):
            return body
        value = int(digits, base)
        if c in "uU":
            if value > 0x10FFFF or 0xD800 <= value < 0xE000:
                return body
            out += chr(value).encode()
        elif value > 255:
            return body
        else:
            out.append(value)
        i += (2 if base == 16 else 1) + size
    text = bytes(out)
    try:
        return text.decode()
    except UnicodeDecodeError:  # JSON turns each stray byte into U+FFFD
        return text.decode(errors="surrogateescape").translate({c: 0xFFFD for c in range(0xDC80, 0xDD00)})


def tokens(src):
    out, i = [], 0
    while i < len(src):
        m = TOKEN.match(src, i)
        if not m:
            raise Refused(f"no token at {i}")
        if m.lastgroup != "skip":
            out.append((m.lastgroup, m[0]))
        i = m.end()
    return out + [("end", "")]


def read(src):
    try:
        return _route(tokens(src))
    except Refused:
        return None


def _route(t):
    i, models = 0, []

    def take(kind=None, text=None):
        nonlocal i
        k, s = t[i]
        if kind and k not in kind or text is not None and s != text:
            raise Refused(f"{s!r} instead of {text or kind}")
        i += 1
        return k, s

    take(text="ROUTE"); take(("ident", "string")); take(text="{"); take(text="PRIORITY"); take(("int",))
    if t[i][1] == "MODEL":
        take()
        while True:
            _, name = take(("ident", "string"))
            ref = {"model": unquote(name) if name[0] == '"' else name}
            models.append(ref)
            if t[i][1] == "(":
                take()
                while t[i][1] != ")":
                    _, key = take(("ident",)); take(text="=")
                    kind, value = take(("string", "int", "float", "ident"))
                    want = KEYS.get(key)
                    if want == "string" and kind == "string":
                        ref[NAMES.get(key, key)] = unquote(value)
                    elif want == "bool" and value in ("true", "false"):
                        ref[key] = value == "true"
                    elif want == "number" and kind in ("int", "float") or want == "int" and kind == "int":
                        ref[key] = float(value) if want == "number" else int(value)
                    if t[i][1] != ")":
                        take(text=",")
                take()
            if t[i][1] != ",":
                break
            take()
    take(text="}"); take(("end",))
    return models
