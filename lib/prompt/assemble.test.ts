import { describe, expect, it } from "vitest";

import { assemblePrompt } from "@/lib/prompt/assemble";
import { emptyProjectState, type Paper } from "@/lib/db/types";

const paper: Paper = {
  id: "paper-1",
  userId: "user-1",
  projectId: "proj-1",
  source: "semantic_scholar",
  externalId: "abc",
  title: "Attention Is All You Need",
  authors: ["Vaswani"],
  year: 2017,
  abstract: null,
  url: "https://example.com",
  citationCount: 100,
  stance: "foundational",
  doi: "10.48550/arXiv.1706.03762",
  publicationYear: 2017,
  openAccessUrl: null,
  createdAt: new Date().toISOString(),
};

describe("assemblePrompt", () => {
  it("is a pure function of project state and allowed papers", () => {
    const state = {
      ...emptyProjectState(),
      interest: "retrieval-augmented grading of short answers",
    };
    const input = {
      projectName: "Demo",
      state,
      papers: [paper],
      decisions: [],
      latestSummary: "Student is exploring RAG for grading.",
      recentMessages: [
        { role: "user" as const, content: "I care about education NLP." },
      ],
      userMessage: "What should I read?",
    };

    const first = assemblePrompt(input);
    const second = assemblePrompt(input);

    expect(first).toEqual(second);
    expect(first.system).toContain("Attention Is All You Need");
    expect(first.system).toContain("Allowed papers");
    expect(first.system).toContain("Never invent");
    expect(first.system).toContain("do NOT ghostwrite");
    expect(first.system).not.toContain("Write the Introduction");
    expect(first.user).toContain("What should I read?");
    expect(first.user).toContain("source of truth");
  });

  it("refuses citations when the papers table is empty", () => {
    const assembled = assemblePrompt({
      projectName: "Empty",
      state: emptyProjectState(),
      papers: [],
      decisions: [],
      latestSummary: null,
      recentMessages: [],
      userMessage: "Cite the famous BERT paper.",
    });

    expect(assembled.system).toContain("(none — you must not cite any paper)");
    expect(assembled.system).toContain("Part 1: Get to know your topic");
  });

  it("shows the coach the current step, notes, and tagged papers", () => {
    const state = {
      ...emptyProjectState(),
      phase: "find_question" as const,
      interest: "low-resource grading rubrics",
      background: "Took a machine learning course.",
      constraints: ["8 weeks"],
      candidateQuestions: [
        { id: "1", text: "Do rubrics transfer?", notes: "" },
        { id: "2", text: "Do graders agree?", notes: "" },
      ],
      milestones: {
        ...emptyProjectState().milestones,
        orient_check: "complete" as const,
      },
      studentTakeaways: ["Attention replaces recurrence for sequence modeling."],
      identifiedGaps: ["No study of low-resource grading rubrics."],
      conflictingEvidenceNotes: ["Paper A and B disagree on rubric transfer."],
    };
    const { system } = assemblePrompt({
      projectName: "Steps",
      state,
      papers: [paper],
      decisions: [],
      latestSummary: null,
      recentMessages: [],
      userMessage: "What next?",
    });

    expect(system).toContain("[x] Quiz");
    expect(system).toContain("[ ] Find papers  <- current (still needs: Save 5 papers; Discuss 5 papers with your coach; Compare your papers with each other)");
    expect(system).toContain("Attention replaces recurrence");
    expect(system).toContain("No study of low-resource grading rubrics.");
    expect(system).toContain("Paper A and B disagree");
    expect(system).toContain("tagged=foundational");
    expect(system).toContain("doi=10.48550/arXiv.1706.03762");
    expect(system).toContain("student's own words");
  });

  it("trims long old messages so prompts stay small", () => {
    const { user } = assemblePrompt({
      projectName: "Long",
      state: emptyProjectState(),
      papers: [],
      decisions: [],
      latestSummary: null,
      recentMessages: [{ role: "assistant", content: "x".repeat(5000) }],
      userMessage: "ok",
    });
    expect(user.length).toBeLessThan(1500);
  });
});
