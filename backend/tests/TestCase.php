<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    /**
     * Runs before RefreshDatabase wipes anything.
     */
    protected function setUpTraits()
    {
        $database = (string) config('database.connections.'.config('database.default').'.database');

        if ($database !== ':memory:' && ! str_ends_with($database, '_test')) {
            throw new \RuntimeException("Refusing to run tests on database '{$database}'. Use a *_test database.");
        }

        return parent::setUpTraits();
    }
}
