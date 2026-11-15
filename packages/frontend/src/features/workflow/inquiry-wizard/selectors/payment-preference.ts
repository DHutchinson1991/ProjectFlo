/** Only the selected package's own plan is filled in. A brand default is not. */
export function packagePaymentTemplateId(input: {
    packagePath: unknown;
    selectedPackage: unknown;
    packageDefaultId: number | null | undefined;
    activeTemplateIds: number[];
}): number | null {
    if (input.packagePath !== 'pick') return null;
    if (input.selectedPackage == null || input.selectedPackage === '' || input.selectedPackage === 'none') return null;
    if (input.packageDefaultId != null && input.activeTemplateIds.includes(input.packageDefaultId)) {
        return input.packageDefaultId;
    }
    return null;
}
