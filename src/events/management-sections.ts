import { cancellationSection } from "../cancellation/routes.js";
import { detailsSection, type ManagementSection, publishSection } from "./management.js";

/** Seções da página de gestão, na ordem de exibição. Cada feature acrescenta a sua aqui. */
export const managementSections: ManagementSection[] = [
  (context) => publishSection(context),
  (context) => detailsSection(context),
  (context) => cancellationSection(context),
];
