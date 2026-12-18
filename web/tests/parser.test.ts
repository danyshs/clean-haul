import { describe, expect, test } from "bun:test";
import {
  helpReply,
  normalizeText,
  parseCommand,
  solicitReply,
  type ParsedCommand,
} from "../src/lib/parser";

function expectCommand(input: string): ParsedCommand {
  return parseCommand(input);
}

describe("normalization", () => {
  test("NFD strips accents: ESTÁDO / SOLICITÁR", () => {
    expect(normalizeText("ESTÁDO H01")).toBe("ESTADO H01");
    expect(normalizeText("solicitár")).toBe("SOLICITAR");
  });
  test("case and surrounding whitespace are free", () => {
    expect(normalizeText("  ok 4.5 h01 ")).toBe("OK 4.5 H01");
  });
});

describe("commands", () => {
  test("SOLICITAR with no id defaults to H01", () => {
    expect(expectCommand("SOLICITAR")).toEqual({ kind: "solicitar", clone_from: "H01" });
  });
  test("SOLICITAR H03 clones the named seed", () => {
    expect(expectCommand("SOLICITAR H03")).toEqual({ kind: "solicitar", clone_from: "H03" });
  });
  test("SOLICITAR J101 explicitly is still legal", () => {
    expect(expectCommand("solicitar J101")).toEqual({ kind: "solicitar", clone_from: "J101" });
  });
  test("OK <m3> <Hxx> parses", () => {
    expect(expectCommand("OK 4.5 H01")).toEqual({ kind: "ok", m3: 4.5, job_id: "H01" });
  });
  test("OK <m3> <Jxxx> parses — judge-minted codes close fine", () => {
    expect(expectCommand("ok 4.5 J101")).toEqual({ kind: "ok", m3: 4.5, job_id: "J101" });
  });
  test("OK 4,5 H01 parses — es-CR decimal comma, same value as 4.5", () => {
    expect(expectCommand("OK 4,5 H01")).toEqual({ kind: "ok", m3: 4.5, job_id: "H01" });
  });
  test("ESTADO with a job id parses", () => {
    expect(expectCommand("ESTADO H02")).toEqual({ kind: "estado", job_id: "H02" });
  });
  test("ESTÁDO with accent still parses", () => {
    expect(expectCommand("ESTÁDO H02")).toEqual({ kind: "estado", job_id: "H02" });
  });
});

describe("malformed input -> typed errors or help, never a write path", () => {
  test("HOLA -> help", () => {
    expect(expectCommand("HOLA")).toEqual({ kind: "help" });
  });
  test("empty -> help", () => {
    expect(expectCommand("   ")).toEqual({ kind: "help" });
  });
  test("OK 4.5 (missing job id) -> bad_arity error", () => {
    const r = expectCommand("OK 4.5");
    expect(r).toEqual({ kind: "error", reason: "bad_arity", message: "Formato: OK <m3> <trabajo>" });
  });
  test("OK abc H01 -> bad_m3", () => {
    expect(expectCommand("OK abc H01").kind === "error").toBe(true);
  });
  test("OK -1 H01 -> bad_m3 (positive volumes only)", () => {
    expect(expectCommand("OK -1 H01").kind === "error").toBe(true);
  });
  test("OK 0 H01 -> bad_m3 (zero is not a volume)", () => {
    expect(expectCommand("OK 0 H01").kind === "error").toBe(true);
  });
  test("OK 4,5,5 H01 -> bad_m3 (one separator only)", () => {
    expect(expectCommand("OK 4,5,5 H01").kind === "error").toBe(true);
  });
  test("OK 4.5,3 H01 -> bad_m3 (mixed separators)", () => {
    expect(expectCommand("OK 4.5,3 H01").kind === "error").toBe(true);
  });
  test("OK 4.5 H9 -> bad_job_id (two-digit H only)", () => {
    expect(expectCommand("OK 4.5 H9").kind === "error").toBe(true);
  });
  test("OK 4.5 X99 -> bad_job_id", () => {
    expect(expectCommand("OK 4.5 X99").kind === "error").toBe(true);
  });
  test("ESTADO with no id -> bad_arity (no guessing which job)", () => {
    expect(expectCommand("ESTADO").kind === "error").toBe(true);
  });
  test("SOLICITAR H1 -> bad_job_id", () => {
    expect(expectCommand("SOLICITAR H1").kind === "error").toBe(true);
  });
});

// Short aliases (approved spec, docs/designs/design-trucker-language.md): they
// must hit the canonical branches verbatim — same defaults, same errors — and
// must NOT widen the match: a prefixed token stays unknown and falls to help.
describe("short aliases", () => {
  test("PEDIR alone -> solicit with the default seed", () => {
    expect(expectCommand("PEDIR")).toEqual({ kind: "solicitar", clone_from: "H01" });
  });
  test("pedir H02 (lowercase) -> solicit the named seed", () => {
    expect(expectCommand("pedir H02")).toEqual({ kind: "solicitar", clone_from: "H02" });
  });
  test("PEDIR X99 -> bad_job_id (same error as SOLICITAR X99)", () => {
    expect(expectCommand("PEDIR X99")).toEqual({ kind: "error", reason: "bad_job_id", message: "Trabajo no válido." });
  });
  test("VER J101 -> estado the named job", () => {
    expect(expectCommand("VER J101")).toEqual({ kind: "estado", job_id: "J101" });
  });
  test("VER with no id -> bad_arity, identical to ESTADO's", () => {
    expect(expectCommand("VER")).toEqual({ kind: "error", reason: "bad_arity", message: "Formato: ESTADO <trabajo>" });
  });
  test("PÍDER -> help (accent strip makes it PIDER, an unknown token)", () => {
    expect(expectCommand("PÍDER")).toEqual({ kind: "help" });
  });
  test("PIDE -> help (typo fall-through; no fuzzy matching)", () => {
    expect(expectCommand("PIDE")).toEqual({ kind: "help" });
  });
  test("PEDIRH01 -> help (an alias prefix must not widen the match)", () => {
    expect(expectCommand("PEDIRH01")).toEqual({ kind: "help" });
  });
  test("VERDAD J101 -> help (an alias prefix must not widen the match)", () => {
    expect(expectCommand("VERDAD J101")).toEqual({ kind: "help" });
  });
});

describe("reply text", () => {
  test("the SOLICITAR reply matches the pinned template", () => {
    expect(solicitReply("J101")).toBe(
      "Trabajo J101 creado. Para confirmar en planta envía: OK 4.5 J101",
    );
  });
  test("help reply names the short forms first, exact pin (a trucker decodes this line)", () => {
    expect(helpReply()).toBe(
      "Comandos: PEDIR/SOLICITAR [trabajo] | OK <m3> <trabajo> | VER/ESTADO <trabajo>",
    );
  });
});

describe("zero-PII shape", () => {
  test("parsed commands never carry sender identity", () => {
    const serialized = JSON.stringify([
      expectCommand("SOLICITAR"),
      expectCommand("OK 4.5 H01"),
      expectCommand("ESTADO J101"),
      expectCommand("HOLA"),
    ]);
    expect(serialized).not.toContain('"from"');
    expect(serialized).not.toContain('"From"');
    expect(/"\+?\d[\d\s-]{6,}"/.test(serialized)).toBe(false);
  });
});
