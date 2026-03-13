import { test } from '@japa/runner'

test.group('Example test', () => {
  test('it works', ({ assert }) => {
    assert.isTrue(true)
  })
})
