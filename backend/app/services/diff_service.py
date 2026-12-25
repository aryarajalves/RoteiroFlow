import difflib
import re
from typing import List, Tuple

_TOKEN_RE = re.compile(r"\s+|\S+")


def compute_word_diff(original: str, updated: str) -> Tuple[List[dict], dict]:
    """Calcula diff inline preservando espaços e quebras de linha."""
    if original == updated:
        return (
            [{"kind": "equal", "text": original}] if original else [],
            {"has_changes": False, "added_words": 0, "removed_words": 0},
        )

    orig_tokens = _TOKEN_RE.findall(original)
    new_tokens = _TOKEN_RE.findall(updated)
    matcher = difflib.SequenceMatcher(a=orig_tokens, b=new_tokens, autojunk=False)

    segments: List[dict] = []
    added_words = 0
    removed_words = 0

    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            text = "".join(orig_tokens[i1:i2])
            if text:
                segments.append({"kind": "equal", "text": text})
        elif tag == "delete":
            chunk = orig_tokens[i1:i2]
            removed_words += sum(1 for tok in chunk if tok.strip())
            segments.append({"kind": "removed", "text": "".join(chunk)})
        elif tag == "insert":
            chunk = new_tokens[j1:j2]
            added_words += sum(1 for tok in chunk if tok.strip())
            segments.append({"kind": "added", "text": "".join(chunk)})
        elif tag == "replace":
            rem_chunk = orig_tokens[i1:i2]
            add_chunk = new_tokens[j1:j2]
            removed_words += sum(1 for tok in rem_chunk if tok.strip())
            added_words += sum(1 for tok in add_chunk if tok.strip())
            segments.append({"kind": "removed", "text": "".join(rem_chunk)})
            segments.append({"kind": "added", "text": "".join(add_chunk)})

    return segments, {
        "has_changes": True,
        "added_words": added_words,
        "removed_words": removed_words,
    }
