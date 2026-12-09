import { describe, expect, it } from "vitest";

import { groupObjectNames, matchesPrinterModel, matchMaterialByType, parseProjectSettings, parseSliceInfo, read3mf, Read3mfError, suggestPrintTitle, toBookingFileInfo } from "./gcode3mf";
import { crc32, createZip } from "./zip";

const text = (value: string) => new TextEncoder().encode(value);

const sliceInfo = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header><header_item key="X-BBL-Client-Version" value="02.07.01.57"/></header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="2688"/>
    <metadata key="weight" value="13.60"/>
    <metadata key="support_used" value="false"/>
    <object identify_id="92" name="suporte &amp; motor.stl" skipped="false" />
    <filament id="1" type="PLA" color="#8000FF" used_m="4.56" used_g="13.60" />
  </plate>
  <plate>
    <metadata key="index" value="2"/>
    <metadata key="prediction" value="7200"/>
    <metadata key="weight" value="40.2"/>
    <metadata key="support_used" value="true"/>
    <filament id="1" type="PETG" color="#FFFFFF" used_g="30.0" />
    <filament id="2" type="PLA" color="#000000" used_g="10.2" />
  </plate>
</config>`;

const settings = JSON.stringify({
  printer_model: "Bambu Lab X1 Carbon",
  nozzle_diameter: ["0.4"],
  layer_height: "0.2",
  curr_bed_type: "Cool Plate",
  caminho_local: "C:/Users/alguem/segredo",
});

describe("slice_info.config", () => {
  const plates = parseSliceInfo(sliceInfo);

  it("lê tempo (arredondado para cima), peso, material e suportes de cada mesa", () => {
    expect(plates).toHaveLength(2);
    expect(plates[0]).toMatchObject({ index: 1, printMinutes: 45, weightGrams: 13.6, supportUsed: false });
    expect(plates[0].filaments).toEqual([{ type: "PLA", color: "#8000FF", usedGrams: 13.6 }]);
    expect(plates[1]).toMatchObject({ index: 2, printMinutes: 120, supportUsed: true });
    expect(plates[1].filaments.map((item) => item.type)).toEqual(["PETG", "PLA"]);
  });

  it("decodifica o nome do objeto", () => {
    expect(plates[0].objects).toEqual(["suporte & motor.stl"]);
  });

  it("ignora mesa sem tempo", () => {
    expect(parseSliceInfo("<plate><metadata key=\"index\" value=\"1\"/></plate>")).toEqual([]);
  });
});

describe("configurações do projeto", () => {
  it("guarda só modelo, bico, camada e mesa", () => {
    expect(parseProjectSettings(settings)).toEqual({ printerModel: "Bambu Lab X1 Carbon", nozzleDiameter: 0.4, layerHeight: 0.2, bedType: "Cool Plate" });
  });

  it("aceita configuração ilegível", () => {
    expect(parseProjectSettings("nao e json")).toEqual({ printerModel: null, nozzleDiameter: null, layerHeight: null, bedType: null });
  });
});

describe("read3mf", () => {
  it("lê um .gcode.3mf sem compressão e devolve a miniatura da mesa", async () => {
    const zip = createZip([
      { name: "Metadata/slice_info.config", data: text(sliceInfo) },
      { name: "Metadata/project_settings.config", data: text(settings) },
      { name: "Metadata/plate_1.png", data: new Uint8Array([137, 80, 78, 71]) },
    ]);
    const project = await read3mf(zip.buffer);
    expect(project.plates.map((plate) => plate.index)).toEqual([1, 2]);
    expect(project.plates[0].thumbnail).toEqual(new Uint8Array([137, 80, 78, 71]));
    expect(project.plates[1].thumbnail).toBeNull();
    expect(project.printerModel).toBe("Bambu Lab X1 Carbon");
  });

  it("abre entradas comprimidas (deflate)", async () => {
    const data = text(sliceInfo);
    const compressed = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    const name = text("Metadata/slice_info.config");
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, 8, true);
    local.setUint32(14, crc32(data), true);
    local.setUint32(18, compressed.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(10, 8, true);
    central.setUint32(16, crc32(data), true);
    central.setUint32(20, compressed.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, name.length, true);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, 1, true);
    end.setUint16(10, 1, true);
    const localSize = 30 + name.length + compressed.length;
    end.setUint32(12, 46 + name.length, true);
    end.setUint32(16, localSize, true);
    const zip = new Uint8Array(localSize + 46 + name.length + 22);
    zip.set(new Uint8Array(local.buffer), 0);
    zip.set(name, 30);
    zip.set(compressed, 30 + name.length);
    zip.set(new Uint8Array(central.buffer), localSize);
    zip.set(name, localSize + 46);
    zip.set(new Uint8Array(end.buffer), localSize + 46 + name.length);

    const project = await read3mf(zip.buffer);
    expect(project.plates[0].printMinutes).toBe(45);
  });

  it("recusa projeto sem fatiar e arquivo que não é zip", async () => {
    const semFatia = createZip([{ name: "3D/3dmodel.model", data: text("<model/>") }]);
    await expect(read3mf(semFatia.buffer)).rejects.toMatchObject({ code: "not_sliced" });
    await expect(read3mf(text("isto nao e um zip, mas tem bytes suficientes para tentar").buffer as ArrayBuffer)).rejects.toBeInstanceOf(Read3mfError);
  });
});

describe("dados que vão para a reserva", () => {
  const project = { plates: [], printerModel: "Bambu Lab X1 Carbon", nozzleDiameter: 0.4, layerHeight: 0.2, bedType: "Cool Plate", title: null };

  it("guarda só os campos, sem miniatura nem nome de arquivo", () => {
    const [plate] = parseSliceInfo(sliceInfo);
    expect(toBookingFileInfo(project, { ...plate, thumbnail: new Uint8Array([1]) })).toEqual({
      plate: 1,
      weight_g: 13.6,
      filament: "PLA",
      color: "#8000FF",
      printer_model: "Bambu Lab X1 Carbon",
      nozzle_mm: 0.4,
      layer_mm: 0.2,
      bed_type: "Cool Plate",
      support: false,
    });
  });

  it("escolhe o material só quando um único cadastro combina", () => {
    const materials = [
      { id: "a", name: "PLA Premium" },
      { id: "b", name: "PETG" },
    ];
    expect(matchMaterialByType(materials, "PLA")?.id).toBe("a");
    expect(matchMaterialByType(materials, "TPU")).toBeNull();
    expect(matchMaterialByType([...materials, { id: "c", name: "PLA Silk" }], "PLA")).toBeNull();
    expect(matchMaterialByType(materials, undefined)).toBeNull();
  });

  it("reconhece a impressora pelo modelo", () => {
    expect(matchesPrinterModel({ name: "Bambuzona", model: "X1 Carbon" }, "Bambu Lab X1 Carbon")).toBe(true);
    expect(matchesPrinterModel({ name: "Ender", model: "Creality Ender 3" }, "Bambu Lab X1 Carbon")).toBe(false);
    expect(matchesPrinterModel({ name: "Bambuzona", model: null }, null)).toBe(false);
  });
});

describe("título da impressão", () => {
  it("agrupa objetos repetidos", () => {
    expect(groupObjectNames(["cap", "cap", "cap", "base"])).toBe("cap ×3, base");
  });
  it("usa o nome do projeto, com a mesa quando há várias", () => {
    const plate = { index: 2, objects: ["cap"] };
    expect(suggestPrintTitle({ title: "Suporte", plates: [plate] as never }, plate)).toBe("Suporte");
    expect(suggestPrintTitle({ title: "Suporte", plates: [plate, plate, plate] as never }, plate)).toBe("Suporte (2/3)");
  });
  it("na falta do nome usa os objetos sem repetir", () => {
    const plate = { index: 1, objects: ["cap.stl", "cap.stl"] };
    expect(suggestPrintTitle({ title: null, plates: [plate] as never }, plate)).toBe("cap ×2");
  });
});
