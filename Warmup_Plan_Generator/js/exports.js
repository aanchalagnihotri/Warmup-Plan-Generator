(() => {
  const utf8 = new TextEncoder();
  const xml = value => String(value ?? "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/[<>&"']/g, char => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[char]);
  const suppression = row => row.suppression && row.suppression !== "None"
    ? row.suppression.replace(/^Exclude recipients assigned Creative \d+ on (?=Days? \d)/, "Exclude ")
    : "";
  const columns = plan => plan.generic ? ["Day", "Volume", "Creative"] : ["Day", "Volume", "Segment",
    ...(plan.rows.some(suppression) ? ["Suppression"] : []), "Creative"];
  const segmentLabel = name => name.replace(/ · (?:\d+[–-](30|60|90) days|(30|60|90)-day band)$/,
    (_suffix, window, band) => " · L" + (window ?? band));

  function planRows(plan) {
    if (plan.generic) return plan.rows.map(row => [row.day, row.volume, row.creativeName]);
    const withSuppression = plan.rows.some(suppression);
    return plan.rows.map(row => [
      row.day, row.volume, row.allocation.map(entry => segmentLabel(entry.name)).join("\n"),
      ...(withSuppression ? [suppression(row) || "-"] : []), row.creativeName
    ]);
  }

  const describe = inputs => [["Account", inputs.account], ["Sending domain", inputs.domain],
    ["Domain status", inputs.status], ["Industry", inputs.industry]];

  function worksheet(rows, widths) {
    const cols = widths.map((width, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>').join("");
    const fullRows = rows.map((row, rowIndex) => {
      const height = Math.min(409, 15 * Math.max(1, ...row.map((cell, index) => String(cell).split("\n")
        .reduce((lines, line) => lines + Math.max(1, Math.ceil(line.length / (widths[index] - 2))), 0))));
      const cells = row.map((cell, index) => {
        const ref = String.fromCharCode(65 + index) + (rowIndex + 1);
        const style = rowIndex ? 1 : 2;
        if (typeof cell === "number") return '<c r="' + ref + '" s="' + style + '"><v>' + cell + '</v></c>';
        return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + xml(cell) + '</t></is></c>';
      }).join("");
      return '<row r="' + (rowIndex + 1) + '" ht="' + height + '" customHeight="1">' + cells + '</row>';
    }).join("");
    return '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + cols + '</cols><sheetData>' + fullRows + '</sheetData></worksheet>';
  }

  function zip(files) {
    const directory = [];
    const parts = [];
    let position = 0;
    let directoryLength = 0;
    for (const [name, contents] of Object.entries(files)) {
      const path = utf8.encode(name);
      const data = utf8.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + contents);
      const crc = checksum(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(12, 0x21, true);
      local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true);
      local.setUint32(22, data.length, true);
      local.setUint16(26, path.length, true);
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, 20, true);
      central.setUint16(6, 20, true);
      central.setUint16(14, 0x21, true);
      central.setUint32(16, crc, true);
      central.setUint32(20, data.length, true);
      central.setUint32(24, data.length, true);
      central.setUint16(28, path.length, true);
      central.setUint32(42, position, true);
      parts.push(local.buffer, path, data);
      directory.push(central.buffer, path);
      position += local.byteLength + path.length + data.length;
      directoryLength += central.byteLength + path.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, directory.length / 2, true);
    end.setUint16(10, directory.length / 2, true);
    end.setUint32(12, directoryLength, true);
    end.setUint32(16, position, true);
    return new Blob([...parts, ...directory, end.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }

  function checksum(data) {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function excel(inputs, plan) {
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
    const pkg = "http://schemas.openxmlformats.org/package/2006/relationships";
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
    return zip({
      "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + mime + 'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' + mime + 'worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="' + mime + 'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' + mime + 'styles+xml"/></Types>',
      "_rels/.rels": '<Relationships xmlns="' + pkg + '"><Relationship Id="rId1" Type="' + rel + 'officeDocument" Target="xl/workbook.xml"/></Relationships>',
      "xl/workbook.xml": '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + rel.slice(0, -1) + '"><sheets><sheet name="Warm-up plan" sheetId="1" r:id="rId1"/><sheet name="Account and summary" sheetId="2" r:id="rId2"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships xmlns="' + pkg + '"><Relationship Id="rId1" Type="' + rel + 'worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + rel + 'worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="' + rel + 'styles" Target="styles.xml"/></Relationships>',
      "xl/styles.xml": '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><color rgb="FF0B1222"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1A1F33"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      "xl/worksheets/sheet1.xml": worksheet([columns(plan), ...planRows(plan)],
        plan.generic ? [8, 16, 20] : plan.rows.some(suppression) ? [8, 15, 52, 44, 18] : [8, 15, 52, 18]),
      "xl/worksheets/sheet2.xml": worksheet([["Field", "Value"], ...describe(inputs)], [28, 58])
    });
  }

  function wrap(context, content, width) {
    return String(content).split("\n").flatMap(paragraph => {
      const lines = [];
      let line = "";
      for (let word of paragraph.split(/\s+/)) {
        if (line && context.measureText(line + " " + word).width <= width) {
          line += " " + word;
          continue;
        }
        if (line) lines.push(line);
        while (context.measureText(word).width > width) {
          let end = 1;
          while (context.measureText(word.slice(0, end + 1)).width <= width) end++;
          lines.push(word.slice(0, end));
          word = word.slice(end);
        }
        line = word;
      }
      lines.push(line);
      return lines;
    });
  }

  function pdf(inputs, plan) {
    const width = 1684;
    const height = 1190;
    const headings = columns(plan);
    const widths = plan.generic ? [220, 580, 784] : headings.length === 5 ? [100, 166, 520, 580, 218] : [100, 190, 940, 354];
    const pages = [];
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const typeface = '"Plus Jakarta Sans", "Segoe UI", sans-serif';
    let y;
    const savePage = () => {
      ctx.textAlign = "left";
      ctx.font = "19px " + typeface;
      ctx.fillStyle = "#59626d";
      ctx.fillText("Email Warmup Planner  /  " + (pages.length + 1), 50, height - 33);
      pages.push(Uint8Array.from(atob(canvas.toDataURL("image/jpeg", .88).split(",")[1]), char => char.charCodeAt(0)));
    };
    const start = title => {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#ff5a1f";
      ctx.fillRect(50, 34, 38, 3);
      ctx.fillStyle = "#0b1222";
      ctx.font = "bold 38px " + typeface;
      ctx.fillText(title, 50, 75);
      y = 112;
    };
    start("Email warm-up plan");
    for (const [label, value] of describe(inputs)) {
      ctx.font = "22px " + typeface;
      const lines = wrap(ctx, value, width - 495);
      if (y + lines.length * 27 > height - 78) {
        savePage();
        start("Account and summary");
      }
      ctx.fillStyle = "#0b1222";
      ctx.font = "bold 21px " + typeface;
      ctx.fillText(label, 50, y);
      ctx.font = "22px " + typeface;
      lines.forEach((line, index) => ctx.fillText(line, 437, y + index * 27));
      y += lines.length * 27 + 11;
    }

    const tableHeader = () => {
      ctx.fillStyle = "#1a1f33";
      ctx.fillRect(50, y - 12, width - 100, 58);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 18px " + typeface;
      ctx.textAlign = "center";
      let x = 50;
      headings.forEach((heading, index) => {
        wrap(ctx, heading, widths[index] - 14).forEach((line, lineIndex) => ctx.fillText(line, x + widths[index] / 2, y + 11 + lineIndex * 19));
        x += widths[index];
      });
      y += 49;
    };
    y += 12;
    tableHeader();
    for (const row of planRows(plan)) {
      ctx.font = "18px " + typeface;
      const cells = row.map((cell, index) => wrap(ctx, cell, widths[index] - 14));
      const max = Math.max(...cells.map(cell => cell.length));
      let offset = 0;
      while (offset < max) {
        let available = Math.floor((height - 83 - y) / 22);
        if (available < Math.min(max - offset, 4)) {
          savePage();
          start("Day-wise schedule");
          tableHeader();
          available = Math.floor((height - 83 - y) / 22);
        }
        const lines = Math.min(available, max - offset);
        ctx.fillStyle = row[0] % 2 ? "#fbfbff" : "#fff";
        ctx.fillRect(50, y, width - 100, lines * 22 + 8);
        ctx.fillStyle = "#0b1222";
        ctx.font = "18px " + typeface;
        let x = 50;
        cells.forEach((cell, index) => {
          const top = (lines - Math.min(lines, Math.max(0, cell.length - offset))) * 11;
          cell.slice(offset, offset + lines).forEach((line, n) => ctx.fillText(line, x + widths[index] / 2, y + top + 18 + n * 22));
          x += widths[index];
        });
        y += lines * 22 + 8;
        offset += lines;
      }
    }
    savePage();
    return pdfDocument(pages, width, height);
  }

  function pdfDocument(pages, width, height) {
    const parts = [];
    const offsets = [0];
    let length = 0;
    const append = part => {
      const bytes = typeof part === "string" ? utf8.encode(part) : part;
      parts.push(bytes);
      length += bytes.length;
    };
    const object = (id, ...body) => {
      offsets[id] = length;
      append(id + " 0 obj\n");
      for (const part of body) append(part);
      append("\nendobj\n");
    };
    append("%PDF-1.4\n");
    object(1, "<< /Type /Catalog /Pages 2 0 R >>");
    object(2, "<< /Type /Pages /Count " + pages.length + " /Kids [" +
      pages.map((_, index) => (3 + index * 3) + " 0 R").join(" ") + "] >>");
    pages.forEach((page, index) => {
      const id = 3 + index * 3;
      const draw = "q 842 0 0 595 0 0 cm /Sheet Do Q\n";
      object(id, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Sheet " +
        (id + 1) + " 0 R >> >> /Contents " + (id + 2) + " 0 R >>");
      object(id + 1, "<< /Type /XObject /Subtype /Image /Width " + width + " /Height " + height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + page.length + " >>\nstream\n", page, "\nendstream");
      object(id + 2, "<< /Length " + draw.length + " >>\nstream\n" + draw + "endstream");
    });
    const xref = length;
    append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
    offsets.slice(1).forEach(offset => append(String(offset).padStart(10, "0") + " 00000 n \n"));
    append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(parts, { type: "application/pdf" });
  }

  function download(format, inputs, plan) {
    const blob = (format === "xlsx" ? excel : pdf)(inputs, plan);
    const name = inputs.account.replace(/[<>:"/\\|?*\x00-\x1F]/g, "-").trim() || "Account";
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = name + " - Warm-up Plan." + format;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  window.WarmupExports = { download, excel, pdf, columns, planRows };
})();
