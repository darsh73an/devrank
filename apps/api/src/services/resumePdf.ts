import { inflateSync } from "node:zlib";
import {
  PDFArray,
  PDFContext,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFObjectParser,
  PDFParser,
  PDFRawStream,
  PDFRef,
  PDFString,
} from "pdf-lib";

const maxObjects = 30_000;
const maxStructureBytes = 16 * 1024 * 1024;
const name = (value: string) => PDFName.of(value);
const invalid = () => new Error("Unsupported PDF structure");

/** Bound decompression before the PDF parser opens an object or xref stream. */
class ResumeParser extends PDFParser {
  private remaining = maxStructureBytes;
  private depth = 0;

  override parseObject(): PDFObject {
    if (++this.depth > 100) throw invalid();
    try {
      const object = super.parseObject();
      if (!(object instanceof PDFRawStream)) return object;
      const kind = object.dict.lookup(name("Type"));
      if (kind !== name("ObjStm") && kind !== name("XRef")) return object;

      const filter = object.dict.lookup(name("Filter"));
      if (filter && filter !== name("FlateDecode")) throw invalid();
      if (this.remaining <= 0) throw invalid();
      const bytes = object.getContents();
      const length = filter
        ? inflateSync(bytes, { maxOutputLength: this.remaining }).length
        : bytes.length;
      this.remaining -= length;
      if (this.remaining < 0) throw invalid();

      if (kind === name("ObjStm")) {
        const count = object.dict.lookup(name("N"), PDFNumber).asNumber();
        const offset = object.dict.lookup(name("First"), PDFNumber).asNumber();
        if (
          !Number.isInteger(count) ||
          count < 1 ||
          count > maxObjects ||
          !Number.isInteger(offset) ||
          offset < 1 ||
          offset >= length
        )
          throw invalid();
      } else {
        const count = object.dict.lookup(name("Size"), PDFNumber).asNumber();
        const widths = object.dict.lookup(name("W"), PDFArray);
        if (
          !Number.isInteger(count) ||
          count < 1 ||
          count > maxObjects ||
          widths.size() !== 3 ||
          widths
            .asArray()
            .some(
              (item) =>
                !(item instanceof PDFNumber) ||
                !Number.isInteger(item.asNumber()) ||
                item.asNumber() < 0 ||
                item.asNumber() > 8,
            )
        )
          throw invalid();
        const index = object.dict.lookup(name("Index"));
        let entries = count;
        if (index) {
          if (
            !(index instanceof PDFArray) ||
            index.size() % 2 ||
            index.size() > 2 * maxObjects
          )
            throw invalid();
          entries = 0;
          for (let i = 0; i < index.size(); i += 2) {
            const from = index.lookup(i, PDFNumber).asNumber();
            const amount = index.lookup(i + 1, PDFNumber).asNumber();
            entries += amount;
            if (
              !Number.isInteger(from) ||
              !Number.isInteger(amount) ||
              from < 0 ||
              amount < 0 ||
              from + amount > count ||
              entries > count
            )
              throw invalid();
          }
        }
        const rowWidth = widths
          .asArray()
          .reduce((total, value) => total + (value as PDFNumber).asNumber(), 0);
        if (!rowWidth || entries * rowWidth !== length) throw invalid();
      }
      return object;
    } finally {
      this.depth--;
    }
  }
}

function readRoot(bytes: Buffer) {
  if (
    !/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(
      bytes.toString("latin1", 0, 12),
    )
  )
    throw invalid();
  const trailer =
    /(?:^|[\r\n])startxref[ \t\r\n]+(\d{1,10})[ \t\r\n]+%%EOF[ \t\r\n]*$/.exec(
      bytes.subarray(-1024).toString("latin1"),
    );
  const offset = Number(trailer?.[1]);
  if (!Number.isInteger(offset) || offset < 9 || offset >= bytes.length - 16)
    throw invalid();
  const body = bytes.subarray(offset);
  const xref = body.toString("latin1", 0, 64);
  const context = PDFContext.create();
  const streamHeader = /^\d{1,10}\s+\d{1,5}\s+obj\b/.exec(xref);
  let dictionary;
  if (streamHeader) {
    const stream = PDFObjectParser.forBytes(
      body.subarray(streamHeader[0].length),
      context,
    ).parseObject();
    if (
      !(stream instanceof PDFRawStream) ||
      stream.dict.get(name("Type")) !== name("XRef")
    )
      throw invalid();
    dictionary = stream.dict;
  } else {
    // Check each classic xref entry against the object at its claimed byte offset.
    const table = body.toString("latin1");
    const start = /^xref[ \t]*(?:\r\n|\r|\n)/.exec(table);
    if (!start) throw invalid();
    let cursor = start[0].length;
    const section = /(\d{1,10})[ \t]+(\d{1,10})[ \t]*(?:\r\n|\r|\n)/y;
    const row = /(\d{10}) (\d{5}) ([nf])[ \t]*(?:\r\n|\r|\n)/y;
    const whitespace = /[ \t\r\n]*/y;
    const seen = new Set<number>();
    let entries = 0;
    while (true) {
      whitespace.lastIndex = cursor;
      whitespace.exec(table);
      cursor = whitespace.lastIndex;
      if (table.startsWith("trailer", cursor)) break;
      section.lastIndex = cursor;
      const header = section.exec(table);
      if (!header) throw invalid();
      const first = Number(header[1]);
      const count = Number(header[2]);
      if (
        !count ||
        first + count > maxObjects ||
        (entries += count) > maxObjects
      )
        throw invalid();
      row.lastIndex = section.lastIndex;
      for (let index = 0; index < count; index++) {
        const entry = row.exec(table);
        const objectNumber = first + index;
        if (!entry || seen.has(objectNumber)) throw invalid();
        seen.add(objectNumber);
        if (entry[3] !== "n") continue;
        const at = Number(entry[1]);
        const object = /^(\d{1,10})\s+(\d{1,5})\s+obj\b/.exec(
          bytes.toString("latin1", at, Math.min(at + 48, bytes.length)),
        );
        if (
          at < 9 ||
          at >= offset ||
          Number(object?.[1]) !== objectNumber ||
          Number(object?.[2]) !== Number(entry[2])
        )
          throw invalid();
      }
      cursor = row.lastIndex;
    }
    dictionary = PDFObjectParser.forBytes(
      body.subarray(cursor + "trailer".length),
      context,
    ).parseObject();
  }
  if (!(dictionary instanceof PDFDict) || dictionary.has(name("Encrypt")))
    throw invalid();
  // This endpoint accepts a single revision and one cross-reference format.
  if (dictionary.has(name("Prev")) || dictionary.has(name("XRefStm")))
    throw invalid();
  const root = dictionary.get(name("Root"));
  if (!(root instanceof PDFRef)) throw invalid();
  return root;
}

const blockedKeys = new Set([
  "AA",
  "JS",
  "JavaScript",
  "EmbeddedFiles",
  "EF",
  "AF",
  "XFA",
  "RichMedia",
  "RichMediaContent",
  "RichMediaSettings",
]);
const blockedNames = new Set([
  "JavaScript",
  "Launch",
  "GoToR",
  "GoToE",
  "SubmitForm",
  "ImportData",
  "FileAttachment",
  "EmbeddedFile",
  "RichMedia",
  "Sound",
  "Movie",
  "Rendition",
  "RichMediaExecute",
  "3D",
  "Named",
  "Hide",
  "ResetForm",
  "SetOCGState",
  "GoTo3DView",
]);

function inspectObjects(context: PDFContext, root: PDFRef) {
  const catalog = context.lookup(root, PDFDict);
  if (
    context.trailerInfo.Encrypt ||
    context.trailerInfo.Root !== root ||
    catalog.lookup(name("Type")) !== name("Catalog")
  )
    throw invalid();
  const pages = catalog.lookup(name("Pages"), PDFDict);
  if (pages.lookup(name("Type")) !== name("Pages")) throw invalid();
  const branches = [pages];
  const seenPages = new Set<PDFDict>();
  let leafCount = 0;
  while (branches.length) {
    const branch = branches.pop()!;
    if (seenPages.has(branch) || seenPages.size >= 500) throw invalid();
    seenPages.add(branch);
    const type = branch.lookup(name("Type"));
    if (type === name("Page")) leafCount++;
    else if (type === name("Pages")) {
      const children = branch.lookup(name("Kids"), PDFArray);
      if (children.size() > 500 || branches.length + children.size() > 500)
        throw invalid();
      for (let i = 0; i < children.size(); i++)
        branches.push(children.lookup(i, PDFDict));
    } else throw invalid();
  }
  if (
    !leafCount ||
    pages.lookup(name("Count"), PDFNumber).asNumber() !== leafCount
  )
    throw invalid();

  const objects = context.enumerateIndirectObjects();
  if (objects.length > maxObjects) throw invalid();
  const pending = objects.map(([, object]) => object);
  let inspected = 0;
  while (pending.length) {
    if (++inspected > 250_000) throw invalid();
    const object = pending.pop()!;
    if (object instanceof PDFName && blockedNames.has(object.decodeText()))
      throw invalid();
    if (object instanceof PDFArray) {
      for (const item of object.asArray()) pending.push(item);
    } else if (object instanceof PDFDict || object instanceof PDFRawStream) {
      const dict = object instanceof PDFDict ? object : object.dict;
      if (object instanceof PDFRawStream && dict.has(name("F")))
        throw invalid();
      for (const [key, value] of dict.entries()) {
        const field = key.decodeText();
        if (blockedKeys.has(field)) throw invalid();
        if (
          field === "OpenAction" &&
          !(context.lookup(value) instanceof PDFArray)
        )
          throw invalid();
        if (field === "URI" && dict.lookup(name("S")) === name("URI")) {
          const uri = context.lookup(value);
          if (!(uri instanceof PDFString || uri instanceof PDFHexString))
            throw invalid();
          const destination = URL.parse(uri.decodeText());
          if (
            !destination ||
            !["http:", "https:", "mailto:"].includes(destination.protocol) ||
            destination.username ||
            destination.password
          )
            throw invalid();
        }
        pending.push(value);
      }
    }
  }
}

export async function validateResumePdf(bytes: Buffer) {
  try {
    const root = readRoot(bytes);
    inspectObjects(
      await new ResumeParser(bytes, 100, true).parseDocument(),
      root,
    );
  } catch {
    throw Object.assign(
      new Error(
        "Resume must be a valid, unencrypted PDF without active content",
      ),
      { status: 400 },
    );
  }
}
