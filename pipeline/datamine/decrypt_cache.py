#!/usr/bin/env python3
"""Decrypt ARC Raiders AngelScript cache files (PrecompiledScript.Cache, Binds.Cache).

Algorithm: SplitMix64 stream cipher, XOR from byte 8.
Seed: read from keys/as-seed.txt, not committed (it is hardcoded in PioneerGame.exe).

Usage:
    python3 -I decrypt_cache.py <cache_file> [output_file]
    python3 -I decrypt_cache.py PioneerGame/Script/PrecompiledScript.Cache
    python3 -I decrypt_cache.py PioneerGame/Script/Binds.Cache

Output defaults to decrypted/<basename>_decrypted.bin next to the input.
"""
import os
from pathlib import Path
import struct
import sys

SEED = int((Path(__file__).parent / 'keys/as-seed.txt').read_text(), 16)
GOLDEN = 0x9E3779B97F4A7C15
MUL1 = 0xBF58476D1CE4E5B9
MUL2 = 0x94D049BB133111EB
MASK64 = (1 << 64) - 1
HEADER = 8  # Magic(4) + Version(4)

try:
    import numpy as np
    _HAS_NUMPY = True
except ImportError:
    _HAS_NUMPY = False


def _decrypt_numpy(data: bytes, seed: int) -> bytes:
    n = len(data)
    n_steps = (n + 7) // 8
    offsets = np.arange(n_steps, dtype=np.uint64)
    offsets *= np.uint64(GOLDEN)
    z = np.uint64(seed) + offsets
    z = (z ^ (z >> np.uint64(30))) * np.uint64(MUL1)
    z = (z ^ (z >> np.uint64(27))) * np.uint64(MUL2)
    z ^= z >> np.uint64(31)
    ks = z.view(np.uint8)[:n]  # little-endian on x86
    out = np.frombuffer(data, dtype=np.uint8) ^ ks
    return out.tobytes()


def _decrypt_pure(data: bytes, seed: int) -> bytes:
    out = bytearray(len(data))
    state = seed
    for step in range((len(data) + 7) // 8):
        z = state
        z = ((z ^ (z >> 30)) * MUL1) & MASK64
        z = ((z ^ (z >> 27)) * MUL2) & MASK64
        z = z ^ (z >> 31)
        ks = struct.pack('<Q', z)
        off = step * 8
        end = min(off + 8, len(data))
        for j in range(end - off):
            out[off + j] = data[off + j] ^ ks[j]
        state = (state + GOLDEN) & MASK64
    return bytes(out)


def splitmix64_decrypt(data: bytes, seed: int = SEED) -> bytes:
    if _HAS_NUMPY:
        return _decrypt_numpy(data, seed)
    return _decrypt_pure(data, seed)


def read_fstring(buf: bytes, offset: int) -> tuple[str, int] | None:
    """Read a serialized FString (int32 length including null + chars). Returns (string, new_offset)."""
    if offset + 4 > len(buf):
        return None
    slen = struct.unpack_from('<i', buf, offset)[0]
    if slen == 0:
        return ("", offset + 4)
    if slen < 0:
        # UTF-16 (negative length = char count, 2 bytes each)
        chars = -slen
        end = offset + 4 + chars * 2
        if end > len(buf):
            return None
        try:
            s = buf[offset + 4 : end - 2].decode('utf-16-le')
        except (UnicodeDecodeError, ValueError):
            return None
        return (s, end)
    end = offset + 4 + slen
    if slen > 10000 or end > len(buf):
        return None
    try:
        s = buf[offset + 4 : end - 1].decode('utf-8')
    except (UnicodeDecodeError, ValueError):
        return None
    return (s, end)


def preview_script(pt: bytes):
    """Print a summary of a decrypted ASPJ payload."""
    if len(pt) < 24:
        return
    guid = pt[:16]
    build_id = struct.unpack_from('<I', pt, 16)[0]
    module_count = struct.unpack_from('<I', pt, 20)[0]
    build_names = {1: 'Debug', 2: 'Development', 3: 'Test', 4: 'Shipping'}
    print(f'DataGuid:        {guid.hex()}')
    print(f'BuildIdentifier: {build_id} ({build_names.get(build_id, "?")})')
    print(f'ModuleCount:     {module_count}')
    r = read_fstring(pt, 24)
    if r:
        print(f'  first module:  "{r[0]}"')


def preview_binds(pt: bytes):
    """Print a summary of a decrypted ASBD payload."""
    if len(pt) < 4:
        return
    count = struct.unpack_from('<I', pt, 0)[0]
    print(f'BindingCount:    {count}')
    r = read_fstring(pt, 4)
    if r:
        name, p = r
        r2 = read_fstring(pt, p)
        if r2:
            print(f'  first binding: "{name}" ({r2[0]})')
        else:
            print(f'  first binding: "{name}"')


def decrypt_file(input_path: str, output_path: str):
    with open(input_path, 'rb') as f:
        raw = f.read()

    if len(raw) < HEADER:
        print('File too small', file=sys.stderr)
        sys.exit(1)

    magic = raw[:4]
    version = struct.unpack_from('<I', raw, 4)[0]

    if magic == b'ASPJ':
        file_type = 'PrecompiledScript'
    elif magic == b'ASBD':
        file_type = 'Binds'
    else:
        print(f'Unknown magic: {magic.hex()} ({magic!r})', file=sys.stderr)
        sys.exit(1)

    payload = raw[HEADER:]
    print(f'File:    {input_path}')
    print(f'Type:    {file_type} ({magic.decode("ascii")})')
    print(f'Version: {version}')
    print(f'Payload: {len(payload):,} bytes ({"numpy" if _HAS_NUMPY else "pure Python"})')

    plaintext = splitmix64_decrypt(payload)

    if file_type == 'PrecompiledScript':
        preview_script(plaintext)
    else:
        preview_binds(plaintext)

    os.makedirs(os.path.dirname(output_path) or '.', exist_ok=True)
    with open(output_path, 'wb') as f:
        f.write(plaintext)

    print(f'\nDecrypted {len(plaintext):,} bytes -> {output_path}')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(f'Usage: {sys.argv[0]} <cache_file> [output_file]')
        print(f'  Decrypts PrecompiledScript.Cache or Binds.Cache')
        sys.exit(1)

    input_path = sys.argv[1]
    if len(sys.argv) >= 3:
        output_path = sys.argv[2]
    else:
        base = os.path.splitext(os.path.basename(input_path))[0]
        output_path = os.path.join(os.path.dirname(input_path) or '.', 'decrypted', f'{base}_decrypted.bin')

    decrypt_file(input_path, output_path)
