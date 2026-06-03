import {
  AgentInput,
  AgentOutput,
  AgentNode,
  AgentEdge,
  AgentWarning,
  AgentSuggestion,
} from "@viewsys/shared";
import { callLLMParser } from "../../llmClient";

export async function runTestingParser(input: AgentInput): Promise<AgentOutput> {
  const startTime = Date.now();
  const parseErrors: string[] = [];
  let nodes: AgentNode[] = [];
  let edges: AgentEdge[] = [];
  let warnings: AgentWarning[] = [];
  let suggestions: AgentSuggestion[] = [];

  const provider = input.options.anthropicKey ? "claude" : (input.options.geminiKey ? "gemini" : (process.env.GEMINI_API_KEY ? "gemini" : null));
  const apiKey = provider === "claude" ? input.options.anthropicKey : (provider === "gemini" ? (input.options.geminiKey || process.env.GEMINI_API_KEY) : null);

  if (input.options.viewsysMode === "agentic" && provider && apiKey) {
    try {
      const systemPrompt = `You are the Viewsys Testing Specialist Parser. Analyze the uploaded test files deeply.

Identify:
1. Test framework: Jest, Mocha, Vitest, pytest, JUnit 5, RSpec, PHPUnit, Go testing, Cypress, Playwright.
2. Test types: Unit (isolated with mocks), Integration (real dependencies), E2E (browser/API), Snapshot, Property-based.
3. Count test suites (describe/context blocks) and individual test cases (it/test/def test_ blocks).
4. Mocking libraries: jest.mock, sinon, unittest.mock, Mockito, @MockBean, FactoryBot.
5. Coverage configuration: jest --coverage, pytest-cov, JaCoCo.
6. Test patterns: Arrange-Act-Assert, Given-When-Then (BDD), Table-driven tests.
7. Test fixtures and setup/teardown patterns.

Return a valid JSON object matching the Viewsys schema. Prefix all node IDs with 'test-'.
Create descriptive sublabels like "Jest | 12 suites, 47 tests | 3 snapshot tests".`;

      const filesPrompt = input.files.map(f => `=== FILE: ${f.filename} ===\n${f.content}\n`).join("\n");
      const response = await callLLMParser(provider, apiKey, systemPrompt, filesPrompt);
      if (response) {
        nodes = response.nodes || [];
        edges = response.edges || [];
        warnings = response.warnings || [];
        suggestions = response.suggestions || [];
      }
    } catch (err: any) {
      parseErrors.push(`LLM analysis failed: ${err.message}. Falling back to default.`);
    }
  }

  // ─── Enhanced Offline Rule Engine ───────────────────────────────────
  if (nodes.length === 0) {

    const allContent = input.files.map(f => f.content).join("\n");
    const allFilenames = input.files.map(f => f.filename.toLowerCase());

    // ── Test Framework Detection ──
    let testFramework = "Unknown";
    if (allContent.includes("vitest") || allContent.includes("from 'vitest'")) testFramework = "Vitest";
    else if (allContent.includes("jest") || allFilenames.some(f => f.includes("jest.config"))) testFramework = "Jest";
    else if (allContent.includes("mocha") || allContent.includes("chai")) testFramework = "Mocha + Chai";
    else if (allContent.includes("pytest") || allContent.includes("def test_")) testFramework = "pytest";
    else if (allContent.includes("@Test") || allContent.includes("JUnit") || allContent.includes("junit")) testFramework = "JUnit 5";
    else if (allContent.includes("RSpec") || allContent.includes("describe") && allContent.includes("context")) testFramework = "RSpec";
    else if (allContent.includes("PHPUnit") || allContent.includes("TestCase")) testFramework = "PHPUnit";
    else if (allContent.includes("Cypress") || allContent.includes("cy.")) testFramework = "Cypress";
    else if (allContent.includes("Playwright") || allContent.includes("playwright")) testFramework = "Playwright";

    // ── Count Test Suites and Tests ──
    let suiteCount = 0;
    let testCount = 0;
    let snapshotCount = 0;
    let hasE2E = false;
    let hasIntegration = false;
    let hasMocking = false;
    let hasCoverage = false;

    // Detect mocking library
    if (allContent.includes("jest.mock") || allContent.includes("jest.fn") || allContent.includes("jest.spyOn")) hasMocking = true;
    else if (allContent.includes("sinon") || allContent.includes("sinon.stub")) hasMocking = true;
    else if (allContent.includes("unittest.mock") || allContent.includes("@patch")) hasMocking = true;
    else if (allContent.includes("@MockBean") || allContent.includes("Mockito")) hasMocking = true;
    else if (allContent.includes("FactoryBot") || allContent.includes("factory_bot")) hasMocking = true;

    // Detect coverage
    if (allContent.includes("--coverage") || allContent.includes("coverageThreshold") || allContent.includes("pytest-cov") || allContent.includes("JaCoCo")) hasCoverage = true;

    // Detect E2E / Integration
    if (allContent.includes("cy.visit") || allContent.includes("cy.get") || allContent.includes("page.goto") || allContent.includes("Playwright")) hasE2E = true;
    if (allContent.includes("supertest") || allContent.includes("request(app)") || allContent.includes("TestClient") || allContent.includes("@SpringBootTest")) hasIntegration = true;

    const testFileSuites: { file: string; suites: number; tests: number; type: string }[] = [];

    for (const file of input.files) {
      const content = file.content;
      const filename = file.filename.toLowerCase();

      // Count describe/context blocks (suites)
      const suiteMatches = content.match(/(?:describe|context|suite)\s*\(/g);
      const fileSuites = suiteMatches ? suiteMatches.length : 0;
      suiteCount += fileSuites;

      // Count it/test/specify blocks (individual tests)
      const testMatches = content.match(/(?:^|\s)(?:it|test|specify|def\s+test_)\s*\(/gm);
      const fileTests = testMatches ? testMatches.length : 0;
      testCount += fileTests;

      // Count JUnit @Test
      const junitMatches = content.match(/@Test/g);
      if (junitMatches) testCount += junitMatches.length;

      // Snapshot tests
      const snapMatches = content.match(/toMatchSnapshot|toMatchInlineSnapshot/g);
      if (snapMatches) snapshotCount += snapMatches.length;

      // Classify test type
      let type = "Unit";
      if (filename.includes("e2e") || filename.includes("cypress") || filename.includes("playwright") || content.includes("cy.visit") || content.includes("page.goto")) {
        type = "E2E";
      } else if (filename.includes("integration") || content.includes("supertest") || content.includes("request(app)") || content.includes("TestClient")) {
        type = "Integration";
      }

      if (fileTests > 0 || fileSuites > 0) {
        testFileSuites.push({ file: file.filename, suites: fileSuites, tests: fileTests, type });
      }

      // ── Warnings ──
      // TST-001: Missing assertions
      if (!content.includes("expect(") && !content.includes("assert") && !content.includes("should") && !content.includes("toBe") && (filename.includes("test") || filename.includes("spec"))) {
        warnings.push({
          ruleId: "TST-001",
          severity: "medium",
          title: "Test file contains no validation assertions",
          detail: `${file.filename} has test blocks but no expect(), assert(), or should() calls. Tests may pass falsely without actually validating behavior.`,
          sourceRef: `${file.filename}:1`,
          nodeIds: ["test-runner"]
        });
      }

      // TST-002: Skipped tests
      const skippedMatches = content.match(/(?:xit|xdescribe|it\.skip|describe\.skip|test\.skip|@Disabled|@pytest\.mark\.skip)/g);
      if (skippedMatches) {
        warnings.push({
          ruleId: "TST-002",
          severity: "low",
          title: `${skippedMatches.length} skipped test(s) detected`,
          detail: `${file.filename} contains ${skippedMatches.length} skipped/disabled test(s). Ensure these are temporary and tracked for re-enablement.`,
          sourceRef: `${file.filename}:1`,
          nodeIds: ["test-runner"]
        });
      }

      // TST-003: .only() left in tests
      if (content.includes(".only(") || content.includes("fdescribe(") || content.includes("fit(")) {
        warnings.push({
          ruleId: "TST-003",
          severity: "high",
          title: "Focused test (.only) committed to codebase",
          detail: `${file.filename} contains .only(), fdescribe(), or fit() which limits test execution to a subset. Other tests will be silently skipped in CI.`,
          sourceRef: `${file.filename}:1`,
          nodeIds: ["test-runner"]
        });
      }
    }

    // ── Create Nodes ──
    const statsLabel = `${suiteCount} suite${suiteCount !== 1 ? "s" : ""}, ${testCount} test${testCount !== 1 ? "s" : ""}${snapshotCount > 0 ? `, ${snapshotCount} snapshots` : ""}`;

    nodes.push({
      id: "test-runner",
      label: `${testFramework} Runner`,
      sublabel: `${testFramework} | ${statsLabel}`,
      category: "compute",
      suggestedX: 0, suggestedY: 0,
      sourceRef: testFramework === "Jest" ? "jest.config.js:1" : (testFramework === "Vitest" ? "vitest.config.ts:1" : "test.config:1")
    });

    // Unit tests node
    const unitTests = testFileSuites.filter(f => f.type === "Unit");
    if (unitTests.length > 0) {
      const unitTotal = unitTests.reduce((sum, f) => sum + f.tests, 0);
      nodes.push({ id: "test-unit", label: "Unit Tests", sublabel: `${unitTotal} test${unitTotal !== 1 ? "s" : ""} across ${unitTests.length} file${unitTests.length !== 1 ? "s" : ""}${hasMocking ? " | Mocked" : ""}`, category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: `${unitTests[0].file}:1` });
      edges.push({ from: "test-runner", to: "test-unit", label: "executes" });
    }

    // Integration tests node
    if (hasIntegration) {
      const intTests = testFileSuites.filter(f => f.type === "Integration");
      const intTotal = intTests.reduce((sum, f) => sum + f.tests, 0);
      nodes.push({ id: "test-integration", label: "Integration Tests", sublabel: `${intTotal} test${intTotal !== 1 ? "s" : ""} | Real dependencies`, category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: intTests.length > 0 ? `${intTests[0].file}:1` : "integration.test:1" });
      edges.push({ from: "test-runner", to: "test-integration", label: "executes" });
    }

    // E2E tests node
    if (hasE2E) {
      const e2eTests = testFileSuites.filter(f => f.type === "E2E");
      const e2eTotal = e2eTests.reduce((sum, f) => sum + f.tests, 0);
      const e2eTool = allContent.includes("cy.") ? "Cypress" : (allContent.includes("playwright") ? "Playwright" : "Browser");
      nodes.push({ id: "test-e2e", label: "E2E Tests", sublabel: `${e2eTotal} test${e2eTotal !== 1 ? "s" : ""} | ${e2eTool} browser automation`, category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: e2eTests.length > 0 ? `${e2eTests[0].file}:1` : "e2e.test:1" });
      edges.push({ from: "test-runner", to: "test-e2e", label: "executes" });
    }

    // Coverage node
    if (hasCoverage) {
      nodes.push({ id: "test-coverage", label: "Coverage Report", sublabel: "Code coverage analysis enabled", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "coverage:1" });
      edges.push({ from: "test-runner", to: "test-coverage", label: "generates" });
    }

    // Fallback if no tests detected at all
    const nodeCount = nodes.length;
    if (nodeCount <= 1 && testCount === 0) {
      nodes.push({ id: "test-unit", label: "Unit Tests", sublabel: "No tests detected in scanned files", category: "monitor", suggestedX: 0, suggestedY: 0, sourceRef: "tests:1" });
      edges.push({ from: "test-runner", to: "test-unit", label: "executes" });
    }

    // ── Suggestions ──
    if (input.options.includeOptimizations) {
      if (!hasMocking && testCount > 5) {
        suggestions.push({ icon: "🧪", title: "Add mocking library for unit test isolation", detail: `${testCount} tests detected without mocking. Add ${testFramework === "Jest" ? "jest.mock()" : testFramework === "pytest" ? "unittest.mock / pytest-mock" : "a mocking library"} to isolate units from external dependencies.`, category: "reliability" });
      }
      if (!hasCoverage) {
        suggestions.push({ icon: "📊", title: "Enable test coverage reporting", detail: `Add ${testFramework === "Jest" ? "--coverage flag to jest" : testFramework === "pytest" ? "pytest-cov plugin" : "coverage reporting"} to track untested code paths and prevent regression.`, category: "reliability" });
      }
      if (!hasE2E && !hasIntegration) {
        suggestions.push({ icon: "🌐", title: "Add integration or E2E test layer", detail: "Only unit tests detected. Consider adding Cypress/Playwright for E2E or supertest/TestClient for API integration testing to validate end-to-end user flows.", category: "reliability" });
      }
    }
  }

  const durationMs = Date.now() - startTime;

  return {
    agentId: input.agentId,
    format: "testing",
    nodes,
    edges,
    warnings,
    suggestions,
    metadata: {
      confidence: provider ? 0.95 : 0.85,
      parseErrors,
      truncated: false,
      durationMs
    }
  };
}
