export type Capabilities = {
  mode:
    | "restricted_account"
    | "restricted_scheduling"
    | "educational_demo"
    | "development";
  schedulingEnabled?: boolean;
  clientGeminiHelpEnabled?: boolean;
  production: boolean;
  clinicalEnabled: boolean;
  signupEnabled: boolean;
  demoEnabled: boolean;
  message: string;
};
export async function loadCapabilities(): Promise<Capabilities> {
  const response = await fetch("/api/v1/system/capabilities", {
    credentials: "omit",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  const result = await response.json();
  const data: Capabilities = result?.data;
  if (
    !response.ok ||
    result.success !== true ||
    !data ||
    ![
      "restricted_account",
      "restricted_scheduling",
      "educational_demo",
      "development",
    ].includes(data.mode) ||
    typeof data.production !== "boolean" ||
    typeof data.clinicalEnabled !== "boolean" ||
    typeof data.signupEnabled !== "boolean" ||
    typeof data.demoEnabled !== "boolean" ||
    typeof data.message !== "string"
  )
    throw Error("The service mode could not be verified.");
  if (
    data.clientGeminiHelpEnabled !== undefined &&
    (data.clientGeminiHelpEnabled !== true ||
      data.mode !== "restricted_scheduling" ||
      !data.production)
  )
    throw Error("The configured help mode is inconsistent.");
  if (
    data.mode === "restricted_account" ||
    data.mode === "restricted_scheduling"
  ) {
    if (
      !data.production ||
      data.clinicalEnabled ||
      data.signupEnabled ||
      data.demoEnabled ||
      (data.mode === "restricted_scheduling"
        ? data.schedulingEnabled !== true
        : data.schedulingEnabled === true)
    )
      throw Error("The configured service mode is inconsistent.");
  } else if (data.production || data.schedulingEnabled === true)
    throw Error("The configured service mode is inconsistent.");
  return data;
}
