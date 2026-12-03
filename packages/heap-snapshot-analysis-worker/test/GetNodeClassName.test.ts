import { expect, test } from '@jest/globals'
import * as GetNodeClassName from '../src/parts/GetNodeClassName/GetNodeClassName.js'

test.each([
  ['hidden', '', '(system)'],
  ['code', '', '(compiled code)'],
  ['regexp', '', 'RegExp'],
  ['closure', '', 'Function'],
  ['string', 'string', '(string)'],
  ['object', 'test', 'test'],
  ['native', 'test', 'test'],
  ['other', 'test', '(other)'],
])('returns the class name for a %s node with name "%s"', (nodeType, nodeName, expected) => {
  expect(GetNodeClassName.getNodeClassName(nodeType, nodeName)).toBe(expected)
})
