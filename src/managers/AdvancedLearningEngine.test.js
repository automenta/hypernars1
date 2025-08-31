import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals';
import {AdvancedLearningEngine} from './AdvancedLearningEngine.js';
import {TruthValue} from '../support/TruthValue.js';
import {Budget} from '../support/Budget.js';
import {id} from '../support/utils.js';
import {cleanupTestNar, createMockHyperedgeForNar, setupTestNar} from "../testing/testUtils.js";

describe('AdvancedLearningEngine', () => {
    let nar;
    let engine;
    let createMockHyperedge;

    beforeEach(() => {
        const setup = setupTestNar({mock: true});
        nar = setup.nar;
        engine = new AdvancedLearningEngine(nar, nar.config.advancedLearningEngine);
        createMockHyperedge = createMockHyperedgeForNar(nar);

        // Clear maps and buffers manually
        nar.state.hypergraph.clear();
        nar.derivationEngine.rules.clear();
        engine.experienceBuffer = [];
        engine.patternMemory.clear();
        engine.ruleAdaptor.ruleProductivity.clear();
    });

    afterEach(() => {
        cleanupTestNar();
    });

    describe('Experience Handling', () => {
        it('should record an experience and add it to the buffer', () => {
            engine.recordExperience({context: 'test'}, {success: true});
            expect(engine.experienceBuffer.length).toBe(1);
            expect(engine.experienceBuffer[0].context.context).toBe('test');
        });

        it('should prune the experience buffer when it exceeds max size', () => {
            engine.config.experienceBufferMaxSize = 5;
            for (let i = 0; i < 10; i++) {
                engine.recordExperience({context: `test${i}`}, {success: true});
            }
            expect(engine.experienceBuffer.length).toBe(5);
            expect(engine.experienceBuffer[0].context.context).toBe('test5');
        });

        it('should process significant experiences based on accuracy', () => {
            const spyAnalyze = jest.spyOn(engine, '_analyzeFailure');
            const spyReinforce = jest.spyOn(engine, '_reinforcePattern');

            engine.recordExperience({}, {accuracy: 0.1});
            expect(spyAnalyze).toHaveBeenCalled();

            engine.recordExperience({}, {accuracy: 0.9});
            expect(spyReinforce).toHaveBeenCalled();

            spyAnalyze.mockRestore();
            spyReinforce.mockRestore();
        });
    });

    describe('Learning Mechanisms', () => {
        it('should analyze failure and penalize the responsible rule and premise', () => {
            const premiseEdge = createMockHyperedge('premise1', 'Term', ['A'], {
                truth: new TruthValue(0.8, 0.8),
                premises: [],
                derivedBy: 'Initial'
            });
            const derivationPath = [
                {id: 'conclusion', derivedBy: 'TestRule'},
                {id: 'premise1', derivedBy: 'Initial'}
            ];
            const experience = {derivationPath, outcome: {accuracy: 0.1}};

            engine._analyzeFailure(experience);

            expect(engine.ruleAdaptor.ruleProductivity.get('TestRule').successes).toBe(0);
            expect(engine.ruleAdaptor.ruleProductivity.get('TestRule').attempts).toBe(1);
            expect(premiseEdge.getStrongestBelief().truth.confidence).toBeLessThan(0.8);
        });

        it('should reinforce patterns and boost confidence for success', () => {
            const premiseEdge = createMockHyperedge('premise1', 'Term', ['A'], {truth: new TruthValue(0.8, 0.8)});
            const derivationPath = [{id: 'premise1'}];
            const experience = {derivationPath, outcome: {accuracy: 0.9}};

            engine._reinforcePattern(experience);
            expect(premiseEdge.getStrongestBelief().truth.confidence).toBeGreaterThan(0.8);
        });

        it('should learn action-consequence mappings', () => {
            engine._learnActionConsequence('action1', 'consequence1', true);
            expect(nar.api.addHyperedge).toHaveBeenCalledWith(
                'ActionConsequence',
                ['action1', 'consequence1'],
                expect.any(Object)
            );
        });
    });

    describe('Rule Adaptation', () => {
        it('should disable a rule if its effectiveness is below the threshold', () => {
            nar.derivationEngine.rules.set('BadRule', {enabled: true});
            engine.ruleAdaptor.ruleProductivity.set('BadRule', {successes: 0, attempts: 10});

            engine.ruleAdaptor.adaptDerivationRules();

            expect(nar.derivationEngine.rules.get('BadRule').enabled).toBe(false);
            expect(nar.emit).toHaveBeenCalledWith('rule-disabled', expect.any(Object));
        });

        it('should re-enable a rule if its effectiveness improves', () => {
            nar.derivationEngine.rules.set('GoodRule', {enabled: false});
            engine.ruleAdaptor.ruleProductivity.set('GoodRule', {successes: 8, attempts: 10});

            engine.ruleAdaptor.adaptDerivationRules();

            expect(nar.derivationEngine.rules.get('GoodRule').enabled).toBe(true);
            expect(nar.emit).toHaveBeenCalledWith('rule-enabled', expect.any(Object));
        });
    });

    describe('Pattern Discovery and Concept Formation', () => {
        beforeEach(() => {
            createMockHyperedge('p1', 'Inheritance', ['A', 'B']);
            createMockHyperedge('p2', 'Inheritance', ['B', 'C']);
            createMockHyperedge('c1', 'Inheritance', ['A', 'C']);
        });

        it('should discover patterns from successful experiences', () => {
            const experienceData = {success: true, premises: ['p1', 'p2'], conclusion: 'c1'};
            engine.recordExperience({/* no context */}, {success: true}, experienceData);

            engine.patternMiner.discoverPatterns();

            const signature = 'Inheritance,Inheritance=>Inheritance';
            expect(engine.patternMemory.has(signature)).toBe(true);
            expect(engine.patternMemory.get(signature).totalCount).toBe(1);
        });

        it('should create a shortcut rule from a successful pattern', () => {
            const signature = 'Inheritance,Inheritance=>Inheritance';
            engine.patternMemory.set(signature, {
                instances: [{premises: ['p1', 'p2'], conclusion: 'c1'}],
                successCount: 4,
                totalCount: 4
            });

            engine.patternMiner.createRulesFromPatterns();

            const expectedPremiseId = id('Conjunction', ['p1', 'p2']);
            expect(nar.api.implication).toHaveBeenCalledWith(expectedPremiseId, 'c1', expect.any(Object));
            expect(nar.emit).toHaveBeenCalledWith('shortcut-created', expect.any(Object));
        });

        it('should form a new concept from a frequent pattern', () => {
            const signature = 'TypeA,TypeB=>TypeC';
            engine.patternMemory.set(signature, {
                totalCount: 5,
                successCount: 4,
            });
            jest.spyOn(engine.conceptFormer, '_getTermsFromSignature').mockReturnValue(['TypeA', 'TypeB']);

            engine.conceptFormer.formNewConcepts();

            const conceptId = id('Concept', ['TypeA', 'TypeB']);
            expect(nar.api.addHyperedge).toHaveBeenCalledWith('Concept', ['TypeA', 'TypeB'], expect.any(Object));
            expect(nar.api.inheritance).toHaveBeenCalledWith(conceptId, 'TypeA', expect.any(Object));
            expect(nar.api.inheritance).toHaveBeenCalledWith(conceptId, 'TypeB', expect.any(Object));
            expect(nar.emit).toHaveBeenCalledWith('concept-formed', expect.any(Object));
        });
    });
});
