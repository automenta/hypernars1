import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals';
import {AdvancedDerivationEngine} from './AdvancedDerivationEngine.js';
import {TruthValue} from '../support/TruthValue.js';
import {Hyperedge} from '../support/Hyperedge.js';
import {id as generateId} from "../support/utils.js";
import {DerivationRuleBase} from "./derivation-rules/DerivationRuleBase.js";
import {cleanupTestNar, createMockHyperedgeForNar, setupTestNar} from "../testing/testUtils.js";

// Mock Rule class for testing registration
class MockRule extends DerivationRuleBase {
    constructor(nar, config, name, options = {}) {
        super(nar, config, name, () => true);
        this.priority = options.priority || 0.5;
        this.applicability = options.applicability || 0.5;
        this.successRate = options.successRate || 0.5;
    }

    execute(hyperedge, event, ruleName) { /* no-op */
    }
}


describe('AdvancedDerivationEngine', () => {
    let nar;
    let engine;
    let createMockHyperedge;

    beforeEach(() => {
        const setup = setupTestNar({mock: true});
        nar = setup.nar;
        engine = new AdvancedDerivationEngine(nar);
        nar.derivationEngine = engine;
        createMockHyperedge = createMockHyperedgeForNar(nar);

        // Clear maps manually since we are using a shared mock object
        nar.state.hypergraph.clear();
        nar.state.index.byArg.clear();
        nar.state.index.derivationCache.clear();
        nar.state.memoization.clear();
        nar.learningEngine.getRuleProductivityStats.mockReturnValue(new Map());
    });

    afterEach(() => {
        cleanupTestNar();
    });

    describe('Rule Management', () => {
        it('should register a new rule with default values', () => {
            const rule = new MockRule(nar, engine.config, 'TestRule');
            engine.registerRule(rule);
            const registeredRule = engine.rules.get('TestRule');
            expect(registeredRule).toBeDefined();
            expect(registeredRule.priority).toBe(0.5);
            expect(registeredRule.applicability).toBe(0.5);
            expect(registeredRule.successRate).toBe(0.5);
        });

        it('should register a new rule with custom options', () => {
            const rule = new MockRule(nar, engine.config, 'TestRuleWithOptions', {
                priority: 0.8,
                applicability: 0.7,
                successRate: 0.9
            });
            engine.registerRule(rule);
            const registeredRule = engine.rules.get('TestRuleWithOptions');
            expect(registeredRule.priority).toBe(0.8);
            expect(registeredRule.applicability).toBe(0.7);
            expect(registeredRule.successRate).toBe(0.9);
        });

        it('should sort rules by priority after registration', () => {
            engine.registerRule(new MockRule(nar, engine.config, 'LowPriorityRule', {priority: 0.2}));
            engine.registerRule(new MockRule(nar, engine.config, 'HighPriorityRule', {priority: 0.8}));
            const ruleNames = [...engine.rules.keys()];
            const highPriorityRuleIndex = ruleNames.findIndex(name => name === 'HighPriorityRule');
            expect(highPriorityRuleIndex).toBeLessThan(ruleNames.length - 1);
        });

        it('should evaluate and update rule priorities based on productivity stats', () => {
            engine.rules.set('ProductiveRule', new MockRule(nar, engine.config, 'ProductiveRule'));
            engine.rules.set('UnproductiveRule', new MockRule(nar, engine.config, 'UnproductiveRule'));

            const stats = new Map([
                ['ProductiveRule', {successes: 8, attempts: 10}],
                ['UnproductiveRule', {successes: 1, attempts: 10}],
            ]);
            nar.learningEngine.getRuleProductivityStats.mockReturnValue(stats);
            engine.evaluateRules();

            const productiveRule = engine.rules.get('ProductiveRule');
            const unproductiveRule = engine.rules.get('UnproductiveRule');

            expect(productiveRule.priority).toBeGreaterThan(unproductiveRule.priority);
        });

        it('should boost a rule success rate', () => {
            const rule = new MockRule(nar, engine.config, 'BoostTest', {successRate: 0.5});
            engine.registerRule(rule);
            engine.boostRuleSuccessRate('BoostTest', 0.2);
            expect(engine.rules.get('BoostTest').successRate).toBe(0.5 * 0.8 + 1 * 0.2);
        });

        it('should penalize a rule success rate', () => {
            const rule = new MockRule(nar, engine.config, 'PenalizeTest', {successRate: 0.5});
            engine.registerRule(rule);
            engine.penalizeRuleSuccessRate('PenalizeTest', 0.2);
            expect(engine.rules.get('PenalizeTest').successRate).toBe(0.5 * 0.8 + 0 * 0.2);
        });
    });

    describe('Derivation Logic', () => {
        it('should derive transitive inheritance (A->B, B->C => A->C)', () => {
            const h1 = createMockHyperedge('h1', 'Inheritance', ['A', 'B']);
            createMockHyperedge('h2', 'Inheritance', ['B', 'C']);
            const event = {
                target: generateId('Inheritance', ['A', 'B']),
                budget: {scale: jest.fn().mockReturnThis()},
                pathLength: 1
            };
            const rule = engine.rules.get('Inheritance');

            // Spy on and mock the side-effect methods
            const spy1 = jest.spyOn(rule, '_findAndDeriveInductionFromInheritance').mockImplementation(() => {
            });
            const spy2 = jest.spyOn(rule, '_derivePropertyInheritance').mockImplementation(() => {
            });

            rule.execute(h1, event, 'Inheritance');
            expect(nar.api.addHyperedge).toHaveBeenCalledWith('Inheritance', ['A', 'C'], expect.any(Object));

            // Restore the original methods
            spy1.mockRestore();
            spy2.mockRestore();
        });

        it('should derive analogy (X~Y, X->P => Y->P)', () => {
            const h_sim = createMockHyperedge('h_sim', 'Similarity', ['X', 'Y']);
            createMockHyperedge('h_inh', 'Inheritance', ['X', 'P']);
            const event = {target: 'h_sim', budget: {scale: jest.fn().mockReturnThis()}, pathLength: 1};
            const rule = engine.rules.get('Similarity');
            rule.execute(h_sim, event, 'Similarity');
            expect(nar.api.inheritance).toHaveBeenCalledWith('Y', 'P', expect.any(Object));
        });

        it('should derive implication (A=>B, A => B)', () => {
            const h_imp = createMockHyperedge('h_imp', 'Implication', ['A', 'B']);
            createMockHyperedge('A', 'Term', ['A']);
            const event = {
                target: 'h_imp',
                activation: 0.9,
                budget: {scale: jest.fn().mockReturnThis()},
                pathHash: 123,
                pathLength: 1,
                derivationPath: []
            };
            const rule = engine.rules.get('Implication');
            rule.execute(h_imp, event, 'Implication');
            expect(nar.propagation.propagate).toHaveBeenCalledWith(expect.objectContaining({target: 'Term(B)'}));
        });

        it('should derive equivalence (A<=>B => A=>B and B=>A)', () => {
            const h_equiv = createMockHyperedge('h_equiv', 'Equivalence', ['A', 'B']);
            const event = {hyperedge: h_equiv, budget: {scale: jest.fn().mockReturnThis()}};
            const rule = engine.rules.get('Equivalence');
            rule.execute(h_equiv, event, 'Equivalence');
            expect(nar.api.implication).toHaveBeenCalledWith('A', 'B', expect.any(Object));
            expect(nar.api.implication).toHaveBeenCalledWith('B', 'A', expect.any(Object));
        });

        it('should derive forward implication (A, A=>B => B)', () => {
            createMockHyperedge('h_imp', 'Implication', ['A', 'B']);
            const h_premise = createMockHyperedge('A', 'Term', ['A']);
            const event = {
                target: 'A',
                activation: 0.9,
                budget: {scale: jest.fn().mockReturnThis()},
                pathHash: 123,
                pathLength: 1,
                derivationPath: []
            };
            const rule = engine.rules.get('ForwardImplication');
            rule.execute(h_premise, event, 'ForwardImplication');
            expect(nar.propagation.propagate).toHaveBeenCalledWith(expect.objectContaining({target: 'Term(B)'}));
        });
    });
});
