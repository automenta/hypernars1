import {jest} from '@jest/globals';
import {NAR} from '../NAR.js';
import {Budget} from "../support/Budget.js";
import {Hyperedge} from "../support/Hyperedge.js";
import {TruthValue} from "../support/TruthValue.js";
import {getArgId, id as generateId} from "../support/utils.js";

/**
 * Generates an array of simple Narsese belief statements.
 * @param {number} count - The number of beliefs to generate.
 * @returns {string[]} An array of Narsese statements.
 */
export function generateBeliefs(count) {
    const beliefs = [];
    for (let i = 0; i < count; i++) {
        beliefs.push(`(<concept_${i} --> property_${i}>).`);
    }
    return beliefs;
}

/**
 * Runs the NAR system for a specified number of cycles and measures execution time.
 * @param {NAR} nar - The NARHyper instance to run.
 * @param {number} cycles - The number of cycles to run.
 * @returns {number} The execution time in milliseconds.
 */
export function runWithTiming(nar, cycles) {
    const startTime = performance.now();
    nar.run(cycles);
    const endTime = performance.now();
    return endTime - startTime;
}

/**
 * Creates a mock NAR object for testing components in isolation.
 * This avoids the overhead of instantiating a full NAR system.
 * @returns {object} A mock NAR object with jest.fn() for key methods.
 */
export const createMockNar = () => {
    const nar = {
        state: {
            hypergraph: new Map(),
            index: {
                byArg: new Map(),
                derivationCache: new Map(),
                addToIndex: jest.fn(),
                removeFromIndex: jest.fn(),
            },
            memoization: new Map(),
            activations: new Map(),
            currentStep: 0,
            eventQueue: {heap: []},
            questionPromises: new Map(),
        },
        api: {
            TruthValue: TruthValue,
            inheritance: jest.fn((...args) => {
                nar.api.addHyperedge('Inheritance', args.slice(0, 2), args[2]);
            }),
            similarity: jest.fn(),
            implication: jest.fn(),
            addHyperedge: jest.fn((type, args, options) => {
                const id = generateId(type, args);
                createMockHyperedgeForNar(nar)(id, type, args, options);
            }),
        },
        propagation: {
            propagate: jest.fn(),
        },
        cognitiveExecutive: {
            getRulePriority: jest.fn().mockReturnValue(1.0),
            monitorDerivation: jest.fn(),
        },
        learningEngine: {
            getRuleProductivityStats: jest.fn().mockReturnValue(new Map()),
        },
        derivationEngine: {
            rules: new Map(),
            evaluateRules: jest.fn(),
        },
        metaReasoner: {
            updateStrategyEffectiveness: jest.fn(),
        },
        conceptFormation: {
            discoverNewConcepts: jest.fn(),
        },
        on: jest.fn(),
        questionHandler: {
            checkQuestionAnswers: jest.fn(),
        },
        expressionEvaluator: {
            parse: jest.fn(str => {
                if (str.includes('->')) {
                    return {type: 'Inheritance', args: str.split('->')};
                }
                return {type: 'Term', args: [str]};
            }),
            parseAndAdd: jest.fn(),
            parseQuestion: jest.fn(),
        },
        config: {
            inferenceThreshold: 0.1,
            maxDerivationDepth: 10,
            beliefCapacity: 5,
            questionTimeout: 1000,
            advancedLearningEngine: {
                experienceBufferMaxSize: 10,
                significantExperienceAccuracyThreshold: 0.2,
                failureAnalysisAccuracyThreshold: 0.3,
                reinforcementAccuracyThreshold: 0.8,
                learningRate: 0.1,
                ruleProductivityMinAttempts: 5,
                ruleDisableEffectivenessThreshold: 0.1,
                ruleEnableEffectivenessThreshold: 0.4,
                patternMinInstances: 3,
                patternSuccessRateThreshold: 0.8,
                conceptFormationMinInstances: 3,
            },
        },
        memoryManager: {
            allocateResources: jest.fn((_, params) => new Budget(params.importance || 0.5, 0.5, 0.5)),
        },
        contradictionManager: {
            detectContradictions: jest.fn(),
        },
        emit: jest.fn(),
        _log: jest.fn(),
    };
    return nar;
};


/**
 * Sets up a test environment for a NAR test.
 * This can create either a real NAR instance or a mock NAR instance.
 * It also spies on Hyperedge.revise.
 *
 * @param {object} options - The options for setting up the test NAR.
 * @param {boolean} [options.mock=false] - Whether to create a mock NAR.
 * @param {object} [options.config={}] - The config for the real NAR.
 * @returns {{nar: (NAR|object), reviseSpy: jest.SpyInstance}}
 */
export function setupTestNar({mock = false, config = {}} = {}) {
    let nar;
    if (mock) {
        nar = createMockNar();
    } else {
        nar = new NAR({useAdvanced: true, ...config});
    }

    const reviseSpy = jest.spyOn(Hyperedge.prototype, 'revise');

    return {nar, reviseSpy};
}

/**
 * Cleans up spies and mocks after a test by restoring all mocks.
 * This should be called in an `afterEach` block.
 */
export function cleanupTestNar() {
    jest.restoreAllMocks();
    jest.clearAllMocks();
}


/**
 * Wraps a test function with fake timers.
 * This is useful for tests that involve asynchronous operations and time.
 *
 * @param {function} testFn - The test function to wrap.
 * @returns {function} The wrapped test function.
 */
export function withFakeTimers(testFn) {
    return async () => {
        jest.useFakeTimers();
        try {
            await testFn();
        } finally {
            jest.runOnlyPendingTimers();
            jest.useRealTimers();
        }
    };
}

/**
 * A factory for creating a mock hyperedge creator.
 * The returned function can be used to create and register mock hyperedges in the NAR state.
 * @param {object} nar - The mock NAR instance.
 * @returns {function} A function to create mock hyperedges.
 */
export const createMockHyperedgeForNar = (nar) => (id, type, args, options = {}) => {
    const {
        truth = new TruthValue(0.9, 0.9),
        budget = new Budget({}),
        ...extraProps
    } = options;

    const edge = new Hyperedge(nar, id, type, args);
    edge.revise({truth, budget});
    Object.assign(edge, extraProps); // Assign any extra properties

    nar.state.hypergraph.set(id, edge);
    if (options.lastAccess) {
        nar.state.activations.set(id, options.lastAccess);
    }
    const officialId = generateId(type, args);
    if (id !== officialId) {
        nar.state.hypergraph.set(officialId, edge);
    }
    args.forEach(arg => {
        const argId = getArgId(arg);
        if (!nar.state.index.byArg.has(argId)) {
            nar.state.index.byArg.set(argId, new Set());
        }
        nar.state.index.byArg.get(argId).add(id);
        nar.state.index.byArg.get(argId).add(officialId);
    });

    // Mock getStrongestBelief if not already mocked
    if (!edge.getStrongestBelief) {
        edge.getStrongestBelief = jest.fn().mockReturnValue({truth, budget, premises: options.premises, derivedBy: options.derivedBy});
    }

    return edge;
};
