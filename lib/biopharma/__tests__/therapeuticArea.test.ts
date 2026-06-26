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

  it("fixes the word-boundary misses surfaced in QA", () => {
    expect(therapeuticArea("Pancreatic Ductal Adenocarcinoma")).toBe("Oncology"); // was Other
    expect(therapeuticArea("Haemophilia A")).toBe("Rare / Genetic"); // British spelling, was Other
    expect(therapeuticArea("Glioblastoma")).toBe("Oncology");
  });

  it("splits Autoimmune from Immunology (classic boundary)", () => {
    // Autoimmune
    expect(therapeuticArea("Rheumatoid Arthritis")).toBe("Autoimmune");
    expect(therapeuticArea("Systemic Lupus Erythematosus")).toBe("Autoimmune");
    expect(therapeuticArea("Crohn's Disease")).toBe("Autoimmune");
    expect(therapeuticArea("Ulcerative Colitis")).toBe("Autoimmune");
    expect(therapeuticArea("Plaque Psoriasis")).toBe("Autoimmune");
    expect(therapeuticArea("Myasthenia Gravis")).toBe("Autoimmune"); // was Other
    expect(therapeuticArea("Sjögren's Syndrome")).toBe("Autoimmune"); // was Other
    expect(therapeuticArea("Alopecia Areata")).toBe("Autoimmune"); // was Other
    expect(therapeuticArea("Juvenile Idiopathic Arthritis")).toBe("Autoimmune");
    // Immunology (allergic / inflammatory, non-autoimmune)
    expect(therapeuticArea("Asthma")).toBe("Immunology");
    expect(therapeuticArea("Atopic Dermatitis")).toBe("Immunology");
    expect(therapeuticArea("Chronic Rhinosinusitis With Nasal Polyps")).toBe("Immunology");
  });

  it("keeps MS in Neuroscience and type-1 diabetes in Metabolic (clinical convention)", () => {
    expect(therapeuticArea("Multiple Sclerosis")).toBe("Neuroscience");
    expect(therapeuticArea("Type 1 Diabetes Mellitus")).toBe("Metabolic");
  });

  it("does NOT classify osteoarthritis as autoimmune/immunology (degenerative)", () => {
    expect(therapeuticArea("Osteoarthritis, Knee")).toBe("Other");
  });

  it("expands coverage for recurring Others", () => {
    expect(therapeuticArea("Alcohol Use Disorder")).toBe("Neuroscience");
    expect(therapeuticArea("Smoking Cessation")).toBe("Neuroscience");
    expect(therapeuticArea("AMD")).toBe("Ophthalmology");
    expect(therapeuticArea("X-Linked Retinitis Pigmentosa")).toBe("Ophthalmology");
    expect(therapeuticArea("Hypertrophic Cardiomyopathy")).toBe("Cardiovascular");
    expect(therapeuticArea("Transthyretin Amyloid Cardiomyopathy (ATTR-CM)")).toBe("Rare / Genetic");
    expect(therapeuticArea("Peripheral Arterial Disease")).toBe("Cardiovascular");
    expect(therapeuticArea("Myelodysplastic Syndromes")).toBe("Oncology");
  });

  it("falls back to Other for genuinely unmatched indications", () => {
    expect(therapeuticArea("Healthy Volunteers")).toBe("Other");
    expect(therapeuticArea("Irritable Bowel Syndrome")).toBe("Other");
    expect(therapeuticArea("")).toBe("Other");
  });
});
