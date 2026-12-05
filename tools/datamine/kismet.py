"""Czytelny zapis bytecode'u funkcji blueprintów (Kismet) z eksportu CUE4Parse (ReadScriptData)."""


def name(o) -> str:
    if isinstance(o, dict):
        if "Name" in o:
            return o["Name"]
        if "ObjectName" in o:
            return o["ObjectName"].split(":")[-1].strip("'")
    return str(o)


def expr(e) -> str:
    if not isinstance(e, dict):
        return repr(e)
    t = e.get("Token")
    if t in ("EX_LocalVariable", "EX_LocalOutVariable", "EX_InstanceVariable"):
        return name((e.get("Variable") or {}).get("Property"))
    if t == "EX_StructMemberContext":
        return f"{expr(e['StructExpression'])}.{'.'.join(e['Property']['Path'])}"
    if t in ("EX_FloatConst", "EX_DoubleConst", "EX_IntConst", "EX_ByteConst"):
        v = e.get("Value")
        return f"{v:g}" if isinstance(v, float) else str(v)
    if t in ("EX_True", "EX_False"):
        return t[3:].lower()
    if t == "EX_StructConst":
        return f"{name(e['Struct'])}({', '.join(expr(p) for p in e.get('Properties') or [])})"
    if t in ("EX_CallMath", "EX_FinalFunction", "EX_LocalFinalFunction", "EX_VirtualFunction", "EX_LocalVirtualFunction"):
        f = e.get("Function") or e.get("VirtualFunctionName")
        return f"{name(f) if isinstance(f, dict) else f}({', '.join(expr(p) for p in e.get('Parameters') or [])})"
    if t == "EX_Cast":
        return expr(e.get("Target"))
    if t == "EX_Context":
        return f"{expr(e.get('ObjectExpression'))}.{expr(e.get('ContextExpression'))}"
    if t == "EX_ArrayConst":
        return "[" + ", ".join(expr(x) for x in e.get("Elements") or []) + "]"
    if t == "EX_Self":
        return "self"
    return t or "?"


def lines(code: list) -> list[str]:
    out = []
    for s in code:
        t = s.get("Token")
        if t in ("EX_Let", "EX_LetBool", "EX_LetObj"):
            out.append(f"{expr(s['Variable'])} = {expr(s['Expression'])}")
        elif t in ("EX_Return", "EX_EndOfScript", "EX_Nothing"):
            continue
        else:
            out.append(expr(s))
    return out
