import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBdMobile, enforceConfig, isValidationError } from '../src/validators/courierDataValidator.js';

test('checkBdMobile accepts valid local numbers', () => {
  assert.equal(checkBdMobile('01712345678'), '01712345678');
  assert.equal(checkBdMobile('01812345678'), '01812345678');
});

test('checkBdMobile normalizes +880 and 880 prefixes', () => {
  assert.equal(checkBdMobile('+8801712345678'), '01712345678');
  assert.equal(checkBdMobile('8801712345678'), '01712345678');
});

test('checkBdMobile strips whitespace and dashes', () => {
  assert.equal(checkBdMobile(' 01712-345678 '), '01712345678');
});

test('checkBdMobile rejects invalid numbers', () => {
  assert.throws(() => checkBdMobile('not-a-phone'), /Invalid Bangladeshi mobile number/);
  assert.throws(() => checkBdMobile('02123456789'), /Invalid Bangladeshi mobile number/);
  assert.throws(() => checkBdMobile('0171234567'), /Invalid Bangladeshi mobile number/);
});

test('enforceConfig throws when variables are missing', () => {
  delete process.env.TEST_FAKE_VAR;
  assert.throws(() => enforceConfig(['TEST_FAKE_VAR']), /Missing required configuration: TEST_FAKE_VAR/);
});

test('enforceConfig passes when variables are set', () => {
  process.env.TEST_FAKE_VAR = 'value';
  assert.doesNotThrow(() => enforceConfig(['TEST_FAKE_VAR']));
  delete process.env.TEST_FAKE_VAR;
});

test('isValidationError identifies validation errors', () => {
  assert.equal(isValidationError(new Error('Invalid Bangladeshi mobile number: x')), true);
  assert.equal(isValidationError(new Error('other')), false);
});
