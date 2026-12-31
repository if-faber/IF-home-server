#!/usr/bin/env python3
"""Blokada wydania: żadna funkcja serwera strony nie może zniknąć po cichu.

Powód: v0.8.9 wyszła bez ok. 1000 linii server.js (dodawanie linków, moduły, wygląd).
Porównuje adresy API z poprzednim wydaniem. Brak któregoś = błąd i obraz się nie buduje.
Adres usunięty celowo wpisujemy w .github/trasy-usuniete.txt, np.: DELETE /api/stare

Użycie: sprawdz-trasy.py NOWA [STARA]   (etykiety lub commity; bez STARA = poprzednie wydanie)
"""
import re, subprocess, sys

KATALOG = "strona/www-helper"
TRASA = re.compile(r"""\bapp\s*\.\s*(get|post|put|patch|delete|all)\s*\(\s*(["'`])(/[^"'`]*)\2""")


def git(*a):
    return subprocess.run(["git", *a], check=True, capture_output=True, text=True).stdout


def trasy(wersja):
    pliki = [p for p in git("ls-tree", "-r", "--name-only", wersja, KATALOG).splitlines()
             if p.endswith(".js") and "/node_modules/" not in p]
    return {f"{m[1].upper()} {m[3]}" for p in pliki for m in TRASA.finditer(git("show", f"{wersja}:{p}"))}


def numer(etykieta):
    m = re.fullmatch(r"(?:strona-)?v(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?", etykieta)
    return tuple(int(x or 0) for x in m.groups()) if m else None


def poprzednia(nowa):
    commit = git("rev-parse", f"{nowa}^{{commit}}").strip()
    n = numer(nowa)
    kandydaci = [(numer(e), e) for e in git("tag").split()
                 if numer(e) and (n is None or numer(e) < n)
                 and git("rev-parse", f"{e}^{{commit}}").strip() != commit]
    return max(kandydaci)[1] if kandydaci else None


def main():
    nowa = sys.argv[1]
    stara = sys.argv[2] if len(sys.argv) > 2 else poprzednia(nowa)
    if not stara:
        sys.exit("STOP: nie znam poprzedniego wydania, nie ma z czym porównać.")
    przed, po = trasy(stara), trasy(nowa)
    if not przed or not po:
        sys.exit(f"STOP: nie znalazłem adresów API ({stara}: {len(przed)}, {nowa}: {len(po)}).")
    try:
        celowe = {" ".join(w.split()) for w in git("show", f"{nowa}:.github/trasy-usuniete.txt").splitlines()
                  if w.strip() and not w.startswith("#")}
    except subprocess.CalledProcessError:
        celowe = set()
    brak = sorted(przed - po - celowe)
    print(f"{stara}: {len(przed)} adresów, {nowa}: {len(po)} adresów")
    if brak:
        print("\n".join(f"  BRAKUJE: {t}" for t in brak))
        sys.exit(f"STOP: zniknęło {len(brak)} funkcji serwera. Wydanie zatrzymane.")
    print("OK: nic nie zniknęło.")


main()
