import { describe, it, expect } from "vitest";
import { therapeuticArea } from "../therapeuticArea";

describe("therapeuticArea", () => {
  it("classifies common biopharma indications", () => {
    expect(therapeuticArea("Non-Small Cell Lung Cancer")).toBe("Oncology");
    expect(therapeuticArea("Mantle Cell Lymphoma")).toBe("Oncology");
    expect(therapeuticArea("Type 2 Diabetes")).toBe("Metabolic");
    expect(therapeuticArea("Obesity")).toBe("Metabolic");
    expect(therapeuticArea("Atopic Dermatitis")).toBe("Immunology");
    expect(therapeuticArea("Alzheimer's Disease")).toBe("Neuroscience");
    expect(therapeuticArea("Heart Failure With Preserved Ejection Fraction")).toBe("Cardiovascular");
    expect(therapeuticArea("Hemophilia A")).toBe("Rare / Genetic");
    expect(therapeuticArea("Respiratory Syncytial Virus")).toBe("Infectious");
    expect(therapeuticArea("Geographic Atrophy")).toBe("Ophthalmology");
  });

  it("falls back to Other for unmatched indications", () => {
    expect(therapeuticArea("Healthy Volunteers")).toBe("Other");
    expect(therapeuticArea("")).toBe("Other");
  });

  it("prefers oncology when a cancer term is present", () => {
    expect(therapeuticArea("Breast Cancer")).toBe("Oncology");
  });
});
