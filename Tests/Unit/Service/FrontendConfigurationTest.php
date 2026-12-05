<?php

declare(strict_types=1);

namespace Webconsulting\VisualEditorEnhancements\Tests\Unit\Service;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use TYPO3\CMS\Core\Authentication\BackendUserAuthentication;
use TYPO3\CMS\Core\Schema\TcaSchemaFactory;
use TYPO3\CMS\Core\Utility\GeneralUtility;
use Webconsulting\VisualEditorEnhancements\Service\BackendUserProvider;
use Webconsulting\VisualEditorEnhancements\Service\CollectionFieldIndex;
use Webconsulting\VisualEditorEnhancements\Service\FeatureFlags;
use Webconsulting\VisualEditorEnhancements\Service\FieldChooserConfigurationService;
use Webconsulting\VisualEditorEnhancements\Service\FrontendConfiguration;
use Webconsulting\VisualEditorEnhancements\Tests\Unit\PageTsConfigPriming;

/**
 * What the edit frame receives as window.visualEditorEnhancements. Three
 * layers decide every switch - the install-wide flag, the user's own setting
 * and the page TSconfig - and a feature is on only when all three allow it.
 */
final class FrontendConfigurationTest extends TestCase
{
    use PageTsConfigPriming;

    /**
     * @var array<string, mixed>|null
     */
    private ?array $confVarsBackup = null;

    #[\Override]
    protected function setUp(): void
    {
        parent::setUp();
        $this->confVarsBackup = $GLOBALS['TYPO3_CONF_VARS'] ?? null;
        $GLOBALS['TYPO3_CONF_VARS']['EXTENSIONS']['visual_editor_enhancements'] = [];
        $GLOBALS['TCA'] = ['tt_content' => ['columns' => []]];
        $this->registerRuntimeCache();
        $this->primePageTsConfig(666, '');
    }

    #[\Override]
    protected function tearDown(): void
    {
        if ($this->confVarsBackup === null) {
            unset($GLOBALS['TYPO3_CONF_VARS']);
        } else {
            $GLOBALS['TYPO3_CONF_VARS'] = $this->confVarsBackup;
        }
        unset($GLOBALS['TCA']);
        GeneralUtility::purgeInstances();
        parent::tearDown();
    }

    #[Test]
    public function everythingIsOnByDefault(): void
    {
        $configuration = $this->build([], 666);
        self::assertSame('{}', json_encode($configuration['collectionTypes'], JSON_THROW_ON_ERROR));
        unset($configuration['collectionTypes']);
        self::assertSame([
            'elementLibraryEnabled' => true,
            'elementLibraryColumns' => 3,
            'contextButtonsEnabled' => true,
            'editableLinksEnabled' => true,
            'fieldChooserMode' => 'tabs',
            'fieldChooserTables' => ['tt_content'],
            'inlineRecordsEnabled' => false,
            'workspaceId' => 0,
            'workspaceTitle' => '',
            'elementRefreshEnabled' => true,
            'colorScheme' => 'auto',
            'actionLabelMode' => 'balloon',
            'entriesLayout' => 'inspector',
            'collectionRows' => 'panel',
        ], $configuration);
    }

    #[Test]
    public function collectionsAreOptInAndIndependentOfTheOrdinaryChooser(): void
    {
        $settings = ['tx_visualeditor_inlineRecords' => 1, 'tx_visualeditor_fieldChooserMode' => 'disabled'];
        self::assertTrue($this->build($settings, 666)['inlineRecordsEnabled']);
        self::assertSame('disabled', $this->build($settings, 666)['fieldChooserMode']);
        $GLOBALS['TYPO3_CONF_VARS']['EXTENSIONS']['visual_editor_enhancements']['inlineRecordsEnabled'] = false;
        self::assertFalse($this->build($settings, 666)['inlineRecordsEnabled']);
    }

    #[Test]
    public function collectionTypesAndTheWorkspaceTitleFollowTheCollectionSwitches(): void
    {
        $index = ['tt_content' => ['cards' => ['items']]];
        $on = $this->build(['tx_visualeditor_inlineRecords' => 1], 666, $index, 4, 'Staging');
        self::assertSame($index, $on['collectionTypes']);
        self::assertSame(4, $on['workspaceId']);
        self::assertSame('Staging', $on['workspaceTitle']);
        $encoded = static fn(array $configuration): string => json_encode($configuration['collectionTypes'], JSON_THROW_ON_ERROR);
        self::assertSame('{}', $encoded($this->build([], 666, $index)), 'The user preference is off by default.');
        self::assertSame('{}', $encoded($this->build(['tx_visualeditor_inlineRecords' => 1], null, $index)), 'No page, no TSconfig scope.');
        $this->primePageTsConfig(668, 'tx_visualeditorenhancements.inlineRecords.enabled = 0');
        self::assertSame('{}', $encoded($this->build(['tx_visualeditor_inlineRecords' => 1], 668, $index)));
    }

    /**
     * An index without entries is still an index: the edit frame renders no
     * collection buttons and never falls back to hover discovery, which it does
     * only when the key is missing (null). PHP encodes [] as a JSON array, so the
     * empty index must be an object.
     */
    #[Test]
    public function anEmptyCollectionIndexIsSerialisedAsAJsonObject(): void
    {
        $json = json_encode($this->build(['tx_visualeditor_inlineRecords' => 1], 666, []), JSON_THROW_ON_ERROR);
        self::assertStringContainsString('"collectionTypes":{}', $json);
        self::assertStringContainsString('"collectionTypes":{}', json_encode($this->build([], 666, []), JSON_THROW_ON_ERROR), 'Feature off: an empty index, not "no index"');
        self::assertStringContainsString('"collectionTypes":{"tt_content":{"cards":["items"]}}', json_encode($this->build(['tx_visualeditor_inlineRecords' => 1], 666, ['tt_content' => ['cards' => ['items']]]), JSON_THROW_ON_ERROR));
    }

    /**
     * @return iterable<string, array{mixed, string}>
     */
    public static function colorSchemeProvider(): iterable
    {
        yield 'light' => ['light', 'light'];
        yield 'dark' => ['dark', 'dark'];
        yield 'auto' => ['auto', 'auto'];
        yield 'unknown value' => ['sepia', 'auto'];
        yield 'not a string' => [1, 'auto'];
    }

    #[Test]
    #[DataProvider('colorSchemeProvider')]
    public function theEditorChromeStartsInTheUsersBackendColorScheme(mixed $setting, string $expected): void
    {
        self::assertSame($expected, $this->build(['colorScheme' => $setting], 666)['colorScheme']);
    }

    /**
     * @return iterable<string, array{mixed, string}>
     */
    public static function actionLabelModeProvider(): iterable
    {
        yield 'balloon' => ['balloon', 'balloon'];
        yield 'caption' => ['caption', 'caption'];
        yield 'inline' => ['inline', 'inline'];
        yield 'stacked' => ['stacked', 'stacked'];
        yield 'icons (1.6/1.7) means balloon' => ['icons', 'balloon'];
        yield 'not set' => [null, 'balloon'];
        yield 'unknown value' => ['all', 'balloon'];
        yield 'not a string' => [1, 'balloon'];
    }

    #[Test]
    #[DataProvider('actionLabelModeProvider')]
    public function theActionBarLabelModeIsTheUsersSettingWithBalloonAsDefault(mixed $setting, string $expected): void
    {
        $settings = $setting === null ? [] : ['tx_visualeditor_actionLabels' => $setting];

        self::assertSame($expected, $this->build($settings, 666)['actionLabelMode']);
        // Page-independent: also without a resolved page.
        self::assertSame($expected, $this->build($settings, null)['actionLabelMode']);
    }

    /**
     * @return iterable<string, array{mixed, string}>
     */
    public static function entriesLayoutProvider(): iterable
    {
        yield 'inspector' => ['inspector', 'inspector'];
        yield 'tray' => ['tray', 'tray'];
        yield 'anchored' => ['anchored', 'anchored'];
        yield 'not set' => [null, 'inspector'];
        yield 'unknown value' => ['drawer', 'inspector'];
        yield 'not a string' => [2, 'inspector'];
    }

    #[Test]
    #[DataProvider('entriesLayoutProvider')]
    public function theEntriesLayoutIsTheUsersSettingWithInspectorAsDefault(mixed $setting, string $expected): void
    {
        $settings = $setting === null ? [] : ['tx_visualeditor_entriesLayout' => $setting];

        self::assertSame($expected, $this->build($settings, 666)['entriesLayout']);
        self::assertSame($expected, $this->build($settings, null)['entriesLayout']);
    }

    /**
     * @return iterable<string, array{mixed, string}>
     */
    public static function collectionRowsProvider(): iterable
    {
        yield 'panel' => ['panel', 'panel'];
        yield 'appender' => ['appender', 'appender'];
        yield 'rows' => ['rows', 'rows'];
        yield 'not set' => [null, 'panel'];
        yield 'unknown value' => ['rail', 'panel'];
        yield 'not a string' => [2, 'panel'];
    }

    #[Test]
    #[DataProvider('collectionRowsProvider')]
    public function theCollectionRowsModeIsTheUsersSettingWithPanelAsDefault(mixed $setting, string $expected): void
    {
        $settings = $setting === null ? [] : ['tx_visualeditor_collectionRows' => $setting];

        self::assertSame($expected, $this->build($settings, 666)['collectionRows']);
        self::assertSame($expected, $this->build($settings, null)['collectionRows']);
    }

    /**
     * @return iterable<string, array{string, string}>
     */
    public static function featureFlagProvider(): iterable
    {
        yield 'element library' => ['elementLibraryEnabled', 'elementLibraryEnabled'];
        yield 'editable links' => ['editableLinksEnabled', 'editableLinksEnabled'];
        yield 'element refresh' => ['elementRefreshEnabled', 'elementRefreshEnabled'];
    }

    #[Test]
    #[DataProvider('featureFlagProvider')]
    public function anInstallWideFlagSwitchesTheFeatureOff(string $flag, string $configurationKey): void
    {
        $GLOBALS['TYPO3_CONF_VARS']['EXTENSIONS']['visual_editor_enhancements'][$flag] = false;

        self::assertFalse($this->build([], 666)[$configurationKey]);
    }

    #[Test]
    public function theFieldChooserFlagDisablesTheChooserAndItsTables(): void
    {
        $GLOBALS['TYPO3_CONF_VARS']['EXTENSIONS']['visual_editor_enhancements']['fieldChooserEnabled'] = false;

        $configuration = $this->build([], 666);

        self::assertSame('disabled', $configuration['fieldChooserMode']);
        self::assertSame([], $configuration['fieldChooserTables']);
    }

    #[Test]
    public function theUserSettingsNarrowWhatTheFlagsAllow(): void
    {
        $configuration = $this->build([
            'tx_visualeditor_showLibrary' => 0,
            'tx_visualeditor_showContextButtons' => 0,
            'tx_visualeditor_fieldChooserMode' => 'sections',
            'tx_visualeditor_panelColumns' => 1,
        ], 666);

        self::assertFalse($configuration['elementLibraryEnabled']);
        self::assertFalse($configuration['contextButtonsEnabled']);
        // The link buttons are context buttons too.
        self::assertFalse($configuration['editableLinksEnabled']);
        self::assertSame('sections', $configuration['fieldChooserMode']);
        self::assertSame(1, $configuration['elementLibraryColumns']);
    }

    #[Test]
    public function anUnknownStoredModeFallsBackToTabsAndAnUnknownColumnCountToWide(): void
    {
        $configuration = $this->build([
            'tx_visualeditor_fieldChooserMode' => 'carousel',
            'tx_visualeditor_panelColumns' => 7,
        ], 666);

        self::assertSame('tabs', $configuration['fieldChooserMode']);
        self::assertSame(3, $configuration['elementLibraryColumns']);
    }

    #[Test]
    public function withoutAResolvedPageThereIsNoTsConfigScopeAndTheChooserStaysOff(): void
    {
        $configuration = $this->build([], null);

        self::assertSame('disabled', $configuration['fieldChooserMode']);
        self::assertSame([], $configuration['fieldChooserTables']);
        self::assertTrue($configuration['elementLibraryEnabled'], 'The page-independent features stay on.');
    }

    #[Test]
    public function pageTsConfigCanSwitchTheChooserOffForAPageTree(): void
    {
        $this->primePageTsConfig(667, 'tx_visualeditorenhancements.fieldChooser.enabled = 0');

        $configuration = $this->build([], 667);

        self::assertSame('disabled', $configuration['fieldChooserMode']);
        self::assertSame([], $configuration['fieldChooserTables']);
    }

    /**
     * @param array<string, mixed> $userSettings
     * @param array<string, array<string, list<string>>>|null $collectionTypes
     *
     * @return array<string, mixed>
     */
    private function build(array $userSettings, ?int $pageId, ?array $collectionTypes = null, int $workspace = 0, string $workspaceTitle = ''): array
    {
        $backendUser = self::createStub(BackendUserAuthentication::class);
        $backendUser->uc = $userSettings;
        $backendUser->workspace = $workspace;
        $backendUserProvider = self::createStub(BackendUserProvider::class);
        $backendUserProvider->method('getOrThrow')->willReturn($backendUser);
        $backendUserProvider->method('workspaceTitle')->willReturn($workspaceTitle);
        $index = null;
        if ($collectionTypes !== null) {
            $index = self::createStub(CollectionFieldIndex::class);
            $index->method('build')->willReturn($collectionTypes);
        }

        $tcaSchemaFactory = self::createStub(TcaSchemaFactory::class);
        $tcaSchemaFactory->method('has')->willReturnCallback(static fn(string $table): bool => isset($GLOBALS['TCA'][$table]));

        return new FrontendConfiguration(
            new FeatureFlags(),
            new FieldChooserConfigurationService($tcaSchemaFactory),
            $backendUserProvider,
            $index,
        )->build($pageId);
    }
}
