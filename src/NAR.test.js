import {afterEach, beforeEach, describe, expect, it} from '@jest/globals';
import {NAR} from './NAR.js';
import {cleanupTestNar, setupTestNar} from './testing/testUtils.js';

describe('NARHyper Core', () => {
    let nar;

    beforeEach(() => {
        ({nar} = setupTestNar());
    });

    afterEach(() => {
        cleanupTestNar();
    });

    it('should handle wildcard queries', () => {
        nar.nal('term1.');
        nar.nal('term2.');
        nar.inheritance('bird', 'animal');

        const results = nar.query('Term(*)', {limit: 5});
        expect(results.length).toBe(2);
        expect(results.map(r => r.id)).toContain('Term(Term(term1))');
        expect(results.map(r => r.id)).toContain('Term(Term(term2))');

        const allResults = nar.query('*', {limit: 5});
        expect(allResults.length).toBe(3);
    });
});