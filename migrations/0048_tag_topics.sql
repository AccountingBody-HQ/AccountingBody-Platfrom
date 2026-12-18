-- ============================================================================
-- 0048_tag_topics.sql
-- Date: 18 Dec 2026 (TP-2b; owner decisions D602, D603, D613-D617)
--
-- NOT APPLIED when this file was committed. It is run ONCE (Part B) by the
-- owner-approved TP-2b database step, after a fresh backup and BEFORE the
-- TP-2b release (this file) is merged. The outcome is recorded in ab-control.
-- Do not run it again: Part B stops itself when any listed note, set or
-- paper already has topics, or when a new topic already exists.
--
-- Why: TP-1 (0047) added the topic lists, all empty. This tags every
-- published study note (1-3 topics) and practice set (1-2) as read on
-- 18 Dec 2026 (export 13:02 UTC), and fills every exam paper's topic list
-- from its official syllabus, so a paper's notes and practice are computed.
--
-- What changes:
--  1. public.study_topics: 6 NEW rows (152 -> 158): five topics that sit on
--     no exam paper (cryptocurrency-and-digital-assets, trading-and-technical-analysis, insurance-and-annuities, personal-finance, business-statistics) and business-law-insolvency.
--  2. public.qualification_papers: topics set on all 82 papers (each was empty).
--  3. public.articles: topics set on 2022 published notes (each was empty).
--  4. public.question_sets: topics set on 184 published practice sets (each was empty).
--  Only the topics column changes: updated_at and every other column keep their
--  values (no trigger on articles or question_sets; Part B checks). No address,
--  no other row, table, policy, grant or trigger changes. A note or set published
--  after the export is not listed and stays untagged (the admin shows the count).
--
-- Order: fresh backup -> Part A (read-only) -> Part B once -> Part A again
-- (read-only) -> then this file's release is merged.
-- Undo: Part C, only with the owner's approval (every tag and paper edit made
-- in the admin since is lost).
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part A — read-only check (run as: BEGIN READ ONLY; … ROLLBACK;)
-- ----------------------------------------------------------------------------
-- SELECT 'a|topics|' || count(*) || '|new|' || count(*) FILTER (WHERE slug IN ('cryptocurrency-and-digital-assets', 'trading-and-technical-analysis', 'insurance-and-annuities', 'personal-finance', 'business-statistics', 'business-law-insolvency')) FROM public.study_topics;
-- SELECT 'a|papers|' || count(*) || '|with_topics|' || count(*) FILTER (WHERE topics <> '{}') FROM public.qualification_papers;
-- SELECT 'a|articles_published|' || count(*) || '|tagged|' || count(*) FILTER (WHERE topics <> '{}') FROM public.articles WHERE status = 'published';
-- SELECT 'a|question_sets_published|' || count(*) || '|tagged|' || count(*) FILTER (WHERE topics <> '{}') FROM public.question_sets WHERE status = 'published';
-- SELECT 'a|triggers|' || count(*) FROM pg_trigger WHERE tgrelid IN ('public.articles'::regclass, 'public.question_sets'::regclass) AND NOT tgisinternal;
-- SELECT 'a|updated_at|' || md5(string_agg(id::text || updated_at::text, ',' ORDER BY id)) FROM public.articles WHERE status = 'published';


-- ----------------------------------------------------------------------------
-- Part B — the change (one transaction; stops itself if anything is unexpected)
-- ----------------------------------------------------------------------------
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '120s';

CREATE TEMP TABLE tp2_notes (id text PRIMARY KEY, topics text[] NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE tp2_sets (id text PRIMARY KEY, topics text[] NOT NULL) ON COMMIT DROP;
CREATE TEMP TABLE tp2_papers (slug text PRIMARY KEY, topics text[] NOT NULL) ON COMMIT DROP;

INSERT INTO tp2_notes (id, topics)
SELECT unnest(g.ids), g.topics::text[] FROM (VALUES
    ('{accounting-principles-and-concepts}', ARRAY[
      '0e638513-3f2a-4335-b7ed-658edb7034cb', '10c0aab2-44eb-43b7-967f-79f76add7370', '1871fcd0-ad63-4413-add4-ae24d3f03f2a',
      '1cc72676-2f38-4e65-aae6-bb5af5ed801f', '21aec437-7f0f-48be-8674-09508275c9c7', '22bf9e2a-8859-4a81-91fe-c1fab966f2eb',
      '3d7675cc-b250-4c4e-9939-f3e060a475be', '3fba6f6f-9cc3-4d61-8b36-aeb6f078503c', '49cb66f7-d8e6-4081-8ced-e1f11e4ea142',
      '4a4cd8f5-f315-4cb1-a142-ccd5887a5015', '55597b81-b57f-4d9e-aae8-8d8f5fa849b7', '5716a2ab-ecbf-49bd-bfd1-bce6feb5f9f7',
      '59b51602-cc56-46d6-aa44-4b6267a35923', '677a8dfd-a531-494b-9f3f-e08a6dc48828', '72ad896b-c6ab-4b35-b9a5-d175c5f1df5f',
      '770931a5-4cdf-4b16-abf5-664f5450f47a', '8cb96db1-b0a7-4026-9b20-14a99967d16b', '9480781a-1bf5-49b1-8461-379e5d87b494',
      '9aad7b70-c882-4a5e-89ee-86bffeaa6b29', 'a002d5c6-eafa-4324-b2b2-39ae3cb858dc', 'a021adeb-1da0-4d9c-b171-8c7df27fb2cd',
      'a80bf6a1-ad15-4197-9b12-33256327c8b8', 'acaa0a38-c421-40ad-a0f9-efbaf3c515a4', 'b32df7f2-7921-4322-bc5e-a66da37f4de3',
      'baf0a6cc-fc2b-4d3b-9fab-18467ebd25a4', 'bb3133c6-a3b1-48eb-9334-89e220efac29', 'bdf5f728-b7d0-4734-bf28-ed7f78a95504',
      'bf2e88a2-c38b-46ae-8445-2e133e728099', 'c733626a-fe6f-4ffd-992e-520da750a22b', 'd3754833-cf92-42bf-a82d-b35ad6571b8f',
      'df4b7b76-73f0-4841-b1c1-cc6ac9323384', 'e4ba929e-b32f-4b8d-aabe-4d152d25c5d4', 'e615fcd8-7007-4847-8e1d-9de73224f5c9',
      'efe227ba-71a0-4e3c-8df7-ba9eeea52f58', 'f1cb6446-c5a3-460b-bb04-218a47115702', 'f4109b13-e664-4570-9304-ef0b33e6dd8a',
      'f56ed3ef-6990-4213-a7ba-8d07e0b67c70'
    ]),
    ('{accounting-principles-and-concepts,accruals-and-prepayments}', ARRAY[
      '397ceb16-1fe9-4220-9add-ab33c8bde1a4', 'a04de769-0ddf-423f-9050-433068f415c9'
    ]),
    ('{accounting-principles-and-concepts,books-of-prime-entry}', ARRAY[
      'b3c165d3-823a-471c-9161-9a5cdb7b9d10'
    ]),
    ('{accounting-principles-and-concepts,conceptual-framework}', ARRAY[
      '0750dd15-1a5d-4655-9424-713c6147582f', '9b959838-2bd7-431b-889a-4deee821f8f6', '9f1c4f86-5d13-480e-b0f0-a678c2092d76',
      'a0088cde-f58d-409f-999e-372f89d019b7'
    ]),
    ('{accounting-principles-and-concepts,going-concern}', ARRAY[
      '378cea33-7128-4938-8843-f3b81f1ae215'
    ]),
    ('{accruals-and-prepayments}', ARRAY[
      '044e5181-657a-46c3-870c-236b19459cb0', '276e7bde-f6e2-4a04-b51f-111cf2d3a724', '33653e14-b34f-429f-99a0-956f471733a3',
      '47e8139d-f460-4a76-b686-228e879b1118', '494576b6-dfb0-4057-a8d7-45e8bb1c19d1', '75a8bfd3-3c80-4d5a-ae22-633dc117e736',
      '84e5e5ba-a572-4ca6-9274-2dbf8587f245', '863483f4-c90b-40eb-b17a-397664bd40e9', '98f7d924-d25e-4318-8246-88fcfcc0a8e7',
      '9bc5a336-0260-479f-b7ca-03b4a8ee4816', 'dd662692-4994-490e-96b4-df6bdb64f333'
    ]),
    ('{accruals-and-prepayments,accounting-principles-and-concepts}', ARRAY[
      'c8cec524-d9ac-43a4-9ac7-2a2ac42500d0'
    ]),
    ('{accruals-and-prepayments,employee-benefits}', ARRAY[
      'd03dff55-6ffb-47e1-bd0e-a4728f35646b'
    ]),
    ('{accruals-and-prepayments,journals-and-error-correction}', ARRAY[
      '6f90c31e-435d-480e-aa6d-dcb30937f1b4'
    ]),
    ('{accruals-and-prepayments,trial-balance}', ARRAY[
      '10b2804c-f1c8-4c53-ac40-92515bb42b47'
    ]),
    ('{activity-based-costing}', ARRAY[
      '03aa6655-03cb-4ac3-824d-f1370b5fb0a2'
    ]),
    ('{activity-based-costing,modern-costing-techniques-target-life-cycle-throughput}', ARRAY[
      'e1272063-aabc-4720-89e8-7fdb749a02fe', 'f6f48921-c829-4f9e-9484-c8acba984fed'
    ]),
    ('{associates-and-joint-arrangements}', ARRAY[
      '45c7d46f-7d16-46cb-b3fe-ce9cfefa7b8e', 'effd9e15-159b-4ec8-883e-1dc8a84bfa11', 'fc1dd40a-ae93-4483-80a0-c711541d3103'
    ]),
    ('{associates-and-joint-arrangements,strategy-and-strategic-analysis}', ARRAY[
      '6295c62d-66b7-4da8-93ed-122a72bb6490', 'fbbdc417-29c9-48fe-897f-0339d9633daa'
    ]),
    ('{audit-evidence-and-procedures}', ARRAY[
      '3989dee3-b438-4f46-ba9c-5b70a9a65370', '4d53c4d8-e98a-4ea6-9969-7ce2676576f9', '5721c8c0-0a94-4914-9255-50086b82cf20',
      '899daeb3-b05a-42ea-b10f-a29fab1f668e', '8a20b2d7-408c-496c-afaf-72d1a5e0d685', 'b193cf9d-d2b5-471b-a0b0-461e52dfc3bc',
      'ef108130-bdbd-4975-9968-5a826c6d2370'
    ]),
    ('{audit-framework-and-regulation}', ARRAY[
      '14c30cdb-e7f3-442a-a1e9-f8ad5d46b2db', '5e2acad2-fa39-4c63-8695-dbd36f8f9a51', '8fd5bf61-420c-40dc-8acf-f285e733f1c0',
      'd0b07b57-4a94-4fb3-98aa-e464f688f37d'
    ]),
    ('{audit-framework-and-regulation,audit-evidence-and-procedures}', ARRAY[
      'd108cae9-d894-4ede-b0c2-7b2ce500b28a'
    ]),
    ('{audit-framework-and-regulation,other-assurance-engagements}', ARRAY[
      'bf2fb03c-e4f3-44bd-a2e9-093845e7a01d'
    ]),
    ('{audit-framework-and-regulation,professional-ethics-in-audit}', ARRAY[
      'f93dc0f7-780f-4e72-a915-5d3df82b1f10'
    ]),
    ('{audit-of-specific-balances,audit-evidence-and-procedures}', ARRAY[
      '50ab16b0-d850-452e-834f-1f7737a28be7'
    ]),
    ('{audit-planning-and-risk-assessment}', ARRAY[
      '051d0b39-8047-48ee-a59f-f011d36dcce1', '625dbe93-4da7-4965-aea5-78595968a33a', '72833f77-0294-404f-8d10-452655dd3359'
    ]),
    ('{audit-reports}', ARRAY[
      '07777fb5-0146-417a-9806-a7b10d30f4a3', '5f26d5dd-551c-44d4-aafc-6b1f3efd590b', '8170fc91-2895-4066-8c08-e4cec726a0be'
    ]),
    ('{balanced-scorecard-and-non-financial-measures}', ARRAY[
      '19119ea9-247a-4bdc-a5b8-61afd9c6b378', 'f16282e9-7acb-4510-a720-4ab61758c094'
    ]),
    ('{balanced-scorecard-and-non-financial-measures,performance-measurement}', ARRAY[
      '89fe7f22-7a7d-47ef-8e95-83071f357096'
    ]),
    ('{bank-reconciliations}', ARRAY[
      '462a937f-5617-4dd3-8b30-9b1ae7b5d3c8', '4bf23b50-2586-4329-8ba9-9a7a05c3f725', '5f8f6a56-9bfc-44dd-860a-36ca6d32891a',
      '71c0b4f9-1d1c-4396-a6af-ce2e62674c9e', '74d4ceb8-8f33-4ac5-90dc-0578c49708b8', 'c363e08d-6871-46e3-a7bc-a641ca06fe8e',
      'dc275576-d55b-472f-9f6d-6ca1e15c3da0'
    ]),
    ('{bank-reconciliations,books-of-prime-entry}', ARRAY[
      'b8c37bb4-84b4-4bac-83ba-579c040d33c4'
    ]),
    ('{bank-reconciliations,control-accounts}', ARRAY[
      '51a1ba8d-add1-4483-a8b9-4a692ddffcbd', '65ea8027-aa00-4b78-bfb2-7f73a4a7f155', 'a1cc4db4-0821-4b0c-8243-2b67139931c7',
      'd6ff482e-f3d5-4067-8f23-f564da387b17', 'f21d2a70-ee81-434c-8fd1-9e5e9e9dd022'
    ]),
    ('{bond-markets}', ARRAY[
      '02f00884-ef55-42b1-83bb-1d50fa01aa1c', '057eac8d-5fd8-42e5-b5c4-a1aade8a4124', '082e30c7-c7e0-436e-afcf-a5288948f132',
      '16d6b887-53b3-4669-955c-0ab27c07898e', '17cad23f-da3c-482a-81d9-9d9e80e0dcdc', '1c4a13e1-daf7-42f5-b997-b96b874dae3e',
      '23383051-1fa1-437b-a463-18d08c045785', '25de285b-d8bc-4863-bc98-644f5f66b1a0', '2bc4437f-1884-4132-90bc-38623f2d9431',
      '2dc2fe98-4424-437e-9840-54a7a9609dfb', '31574ec6-a79c-4e1a-91a8-fe97a784c1fa', '3868a665-4aa0-4d82-a521-efb2bf715397',
      '4124b6b1-4de2-43f7-b6a4-a09ca07c8acc', '41d44553-b390-4b2b-a0be-f22fe0435705', '44add957-e040-4833-ab0e-b2b7d304930f',
      '4dc56389-acd0-45dc-8957-9e27a6f4973b', '4f1af8b9-8c5e-4cc5-b37b-a12b42cb8764', '4fe625b8-26c2-456e-bd33-a1b68d969f40',
      '60f3173c-8394-41db-b5c0-db9d6972bb6f', '610ce097-6dea-493f-a5fe-97a61389b9da', '649717e6-b5ba-4af3-8167-9b556e8a0bf9',
      '68e40d77-057a-448c-a292-eb1a930f9cbf', '7d4947ba-70a1-4661-b6e1-1c9b13f39c96', '7d8f7ec7-9f9b-4930-b53b-6f9b185cacad',
      '7f21269a-a126-4841-85b6-d88ffe126ccf', '8017cc72-7505-4f97-a83f-b98fca7bf156', '88065618-3f0b-4155-8d03-c49e48b68a8c',
      '8be582d7-93bb-4410-8067-afd9d549720b', '90a9d601-fd7e-454d-8bf3-59796554a728', '92dc817a-901b-4dc1-9cc9-15c8a0d9b526',
      '9a0c033e-c411-40ce-84bd-8b8cf71d498e', 'c35759ab-6e2d-4e52-8b6a-be0744f661d0', 'c71a3a4b-63a4-488f-b8b2-41b04d30ae9f',
      'c97c1808-51d9-4505-abe8-11b5c525ea5f', 'cc7f66c5-7664-4b43-854a-7ae5f528e178', 'd5e95148-60ad-4bd3-8892-30e8782fe65c',
      'd8601d22-8fd1-4f55-914f-2d1a4203f41b', 'dc26ae98-c520-4679-b432-1833d96cdcd0', 'e4c53b1b-dec7-4088-ac25-58228e2ba9bb',
      'e6d91d4a-50b9-42eb-a591-cf90c8cede54', 'eddbe9cf-e53b-4be6-912c-8a36e0f41c18', 'f2d63798-a934-4d31-90d1-ff585ee734f1',
      'f3a93687-aea0-4e90-952d-8538345f01bf', 'f42fed09-5979-4228-b744-fe6305ac553f', 'fdd5a7f7-7c1b-42cf-92be-e6ff0aeb7ba3'
    ]),
    ('{bond-markets,cost-of-capital}', ARRAY[
      'c2cfabca-6dfc-4178-af48-d2c7cce05cd6'
    ]),
    ('{bond-markets,derivatives}', ARRAY[
      'eb12f941-4155-4dec-8f5e-08da22a4d2c6'
    ]),
    ('{bond-markets,equity-markets}', ARRAY[
      'b3aee7a6-3984-48fa-ab8d-42da4bafd36d'
    ]),
    ('{bond-markets,foreign-exchange-risk}', ARRAY[
      'e683fd68-a72a-4779-81a2-96b7b5a08a56'
    ]),
    ('{bond-markets,interest-rate-risk}', ARRAY[
      '10540147-2815-4c74-91e6-80d97b866350', '1fb90ee5-c25f-4552-8d31-0cef8f1339f9', '3a05ae38-c08c-47c0-81be-5be711c6f45c',
      '6c35f926-03eb-455e-b89a-e0f5a7f5ca02', 'a8ba0c62-426e-49a0-9b54-a05a7b0403fa', 'c02b4f8c-554f-4ec5-9429-234b4bf35b88',
      'f6a14100-e0eb-44fd-9234-3a023860e917'
    ]),
    ('{bond-markets,investment-portfolios}', ARRAY[
      '6fcf7048-d644-4e6c-a6c1-bdd74c1c0dc5', 'ccf0f437-37de-4c1d-9cc7-21998ef862ad'
    ]),
    ('{bond-markets,monetary-and-fiscal-policy}', ARRAY[
      'ae0c22c2-7e05-4ff0-9242-d9f649c4fd3a'
    ]),
    ('{bond-markets,money-and-capital-markets}', ARRAY[
      '67e39ec0-616f-4302-924a-4e39966c4013'
    ]),
    ('{bond-markets,risk-management-enterprise}', ARRAY[
      'e291a646-a056-46cd-baab-bc47040a18b9'
    ]),
    ('{bond-markets,sources-of-finance}', ARRAY[
      'c3e38f40-e7aa-4d1b-ba90-37be78b4ad97', 'd0c90f9e-0be1-4d20-a22a-70afa545df10', 'e2ea8d9c-d46f-47cf-8497-95fc21773bea'
    ]),
    ('{books-of-prime-entry}', ARRAY[
      '000f2c44-42fc-448e-9ab6-a864ec95e5ec', '0e3459a7-9526-47d9-a529-49254bc30575', '0f3c6b71-f98e-4ef5-8737-82e827e0db96',
      '1cdc8027-ebfc-42da-a57c-b3ec18dc6770', '1e8de60b-32b0-4a03-a09e-bc2381289131', '22ae56b1-8c6a-4ce1-9165-4d1d3e9c1bbe',
      '2f474efd-0371-45ea-8fed-53f1d0694eaf', '34ea534d-aba2-4fc5-bb21-da7739c5b2db', '36920f09-3172-440d-9581-89512f4f6b12',
      '3d8a2455-a558-48f5-8264-729d260660e7', '415734da-20cf-4491-b97f-b9544ac7f801', '542dc0a4-0267-4995-be50-de4be72ed40b',
      '64be6da0-7d24-4163-8144-5b1c8fea927a', '6dc2c8b8-6a09-4039-9d4e-49ffa5eb2b46', '71718172-f81d-4949-9ef9-80b290510e7f',
      '7c675128-6dc9-483a-af1e-1484659678d4', '83140e2b-007d-4b3d-944d-7d2aca2c1238', '8f94dfe5-9b2d-4c4b-8d9f-2a32b1ac0a21',
      '9ca6f626-bdb6-4c23-be94-4cf685e660fa', 'a56e06e7-5988-4457-ba82-38e2cd99f4cc', 'ba88b25b-5f0e-4d07-b2b4-8fba25e56ef7',
      'cce74ffb-be76-446c-a241-b26417a94fd7', 'ce6db51d-6af8-4f65-82d6-b0a659ac5b65', 'd8d9d9b9-462a-4801-8121-e1079679c52f',
      'e8692ded-fb0b-4ee9-b457-207cd2fe82e5', 'ec18e053-e97b-465d-806d-6c49f072b72b', 'ec499ed4-695a-4807-baf2-8ace72939be8',
      'ed854fc8-d2cc-4246-9203-1aec5cd74cbe', 'f0751696-ef6d-4402-a2f9-fbb5f5bd7763', 'f23958fa-9c2c-4bd4-8b04-364dada78319'
    ]),
    ('{books-of-prime-entry,bank-reconciliations}', ARRAY[
      'a7a0efbc-1745-4b95-a94b-375de9a30439', 'ba412f1a-d4b0-491f-9365-2fb64d45531a'
    ]),
    ('{books-of-prime-entry,bank-reconciliations,internal-controls}', ARRAY[
      'de1cfacb-c380-45eb-87d3-58e78990484a'
    ]),
    ('{books-of-prime-entry,control-accounts}', ARRAY[
      'fc09244e-75c9-49aa-b56c-5d25e3e16d8c'
    ]),
    ('{books-of-prime-entry,double-entry-bookkeeping}', ARRAY[
      '6e87cf42-35b9-42bb-80aa-319de2e2cf31', 'd304c9da-3085-41c9-aaec-5b9bf034f288', 'd8baedfe-c9a1-4908-810c-a92f507536bd'
    ]),
    ('{books-of-prime-entry,internal-controls}', ARRAY[
      '053e4e56-65d2-46bc-af65-36059c6a6b15', '2e17d65d-0f7a-456b-a661-ebf05f2c6726', '8ae1b447-2c80-40c7-afca-084b0f022f05',
      'ba886b64-bae8-491b-9da0-bd72ec1fe387', 'd2bd2c09-abf3-40af-9d9d-2c4f2d6cf6fe', 'e07f3854-c472-4cf9-96ca-07b9b6fc9fdc'
    ]),
    ('{books-of-prime-entry,journals-and-error-correction}', ARRAY[
      '784b80d7-ee68-48e2-bed2-a32f8bec7552'
    ]),
    ('{books-of-prime-entry,sales-and-purchase-ledgers}', ARRAY[
      '19e2bc7d-de73-49b5-8d1e-1cd6a76502f4', '7495afe3-151b-4062-9b75-8dfde84e8a70', '75f34213-3c0a-453a-b7ba-8555ae73f5bc',
      '81c6e447-a931-4460-a755-fd19046dadd0', 'cd80b62a-d26d-48d6-b6e7-e21746e5b4ae', 'e4212e85-6e4a-4fff-b65c-98b5494fba8a',
      'ef4aa9fe-65b3-488b-b6f9-fd0c8d4f1427'
    ]),
    ('{books-of-prime-entry,tax-administration-and-compliance}', ARRAY[
      '54f59e89-7967-4161-8115-a16d18cb850c'
    ]),
    ('{budgeting}', ARRAY[
      '0f9d9065-4e55-48b6-8220-43d25db479c1', '113b7172-2dde-4c26-b09a-e9a93046c4aa', '129716dc-f182-40ce-a258-4fb9e3ed790b',
      '1bc79256-6634-4c27-bd39-f94e7df68fa0', '223fd08a-43ce-4b13-b8f4-69abbc70a7b1', '23b5f731-c639-4690-9dbc-340e6d9d1eb5',
      '3cdfee98-a25c-44b2-8549-507d3098510e', '4c55f27e-c517-4870-b298-48ecdef954bc', '579d4e63-04af-481b-bfad-b6aa3da594dd',
      '67579a9a-f630-4d0d-b2ec-c9fa5d85fc33', '6b5cee4f-6cb5-410c-afce-36ba0fdf51da', '70fd71c3-a940-4787-a554-5e3115ba5f68',
      '85d0ec0e-a36e-484a-a1ea-1c610d5fe98e', '8dbdf57e-b1cd-4130-bf36-73df13e3522d', '916470d5-843f-42c3-9459-278389d473fd',
      '9d3ef088-61e3-491c-9de3-012ff3aefb39', 'c0b7e34e-7942-449e-b92e-9d272800a7cc', 'c3c07b39-e536-463d-a96d-db73005e342f',
      'c63fd8f9-62e8-4b1a-9502-f552c51a0d9d', 'c656e4ff-d580-4554-98ea-306efcfcde6a', 'e7f235a8-a78f-426f-8ee4-3b4799f8afd3',
      'f0f8207c-d991-4e74-8459-5843779b2ec6'
    ]),
    ('{budgeting,cash-management}', ARRAY[
      '62959063-695d-4e7a-8a57-731105691b2d', 'bfa9d513-9cb1-4372-b8ca-9cc6410fe9dd'
    ]),
    ('{budgeting,investment-appraisal-npv-and-irr}', ARRAY[
      '0adb54ae-3d54-443e-a609-40bf66b3d749'
    ]),
    ('{budgeting,modern-costing-techniques-target-life-cycle-throughput}', ARRAY[
      'dd922f73-19f0-4359-b62c-e4d7499a2591'
    ]),
    ('{budgeting,overheads-and-absorption-costing}', ARRAY[
      '200cc77b-2082-45dd-b286-2a8c16a03104'
    ]),
    ('{budgeting,performance-measurement}', ARRAY[
      'e696896d-7dcd-4689-baa9-f89cb5a9a9af'
    ]),
    ('{budgeting,strategy-and-strategic-analysis}', ARRAY[
      'bb22df1e-dce9-4a5f-9130-ba2048d2911a'
    ]),
    ('{budgeting,variance-analysis}', ARRAY[
      '0abe90ea-9aa0-4a8c-b475-eaec546334c7', '3afbe19e-d7a2-4b93-8a17-9bd83016de2c'
    ]),
    ('{business-environment-pestel}', ARRAY[
      '5dca5064-4a80-4e57-9ef9-f605180a6810'
    ]),
    ('{business-environment-pestel,business-law-employment}', ARRAY[
      '70aebc11-4d2c-4247-8fb3-300e7b27d4d7'
    ]),
    ('{business-environment-pestel,macroeconomics}', ARRAY[
      'c9d19094-10dd-4d7f-b5f3-d36a54e8fafb'
    ]),
    ('{business-ethics}', ARRAY[
      '0698b6a4-f943-44d5-97ae-c845a069b14f', '306212fc-ca37-4688-9910-af3e15f911a1', '4c694c89-ad7f-48a2-b530-61c90c7d2edb',
      '4e47db14-a6fd-4293-b012-688477568e7e', '6e08d5a5-c29b-45d9-9d29-c7f1d76cf2b2'
    ]),
    ('{business-ethics,fraud-and-error}', ARRAY[
      'd63de61d-7ff2-4bbf-bff7-d9ff80f48654'
    ]),
    ('{business-ethics,interpretation-of-financial-statements}', ARRAY[
      'f93cb782-6782-4bc1-ba79-54f6fc6aba0d'
    ]),
    ('{business-ethics,marketing}', ARRAY[
      'f003aaf1-e852-4609-8fb8-f0d44286aa2a'
    ]),
    ('{business-law-companies,corporate-governance-and-stakeholders}', ARRAY[
      'd6b54774-2680-45ff-bbc7-6dff7f9ce052'
    ]),
    ('{business-law-companies,group-accounts-and-consolidation}', ARRAY[
      'aeafd312-e723-4316-8bf1-f9195e80219a'
    ]),
    ('{business-law-companies,statement-of-changes-in-equity}', ARRAY[
      'f128eae6-9917-4c8e-8920-5496ab2ef0a3'
    ]),
    ('{business-law-contract}', ARRAY[
      '0803df48-a092-48d6-a176-900fb454c445', '31f5a205-d93a-4cbe-8277-1681d94926d0', '4473d341-acc3-443b-b820-079d2eae5136',
      '4ef1ad9f-0778-407e-86e0-29569b76653c', '4f084f86-1c18-457c-9fe7-d28654b6e5ad', '5e6c282d-4f95-4bc3-8c8e-3ba6538c832d',
      '5ee42f22-e8cf-4d0e-9af7-e1d376a560e9', '71a6ddd1-f350-4911-973b-8294bc87aaf7', '89e884da-8151-4666-a446-bf5e872e9e99',
      '9d90e6b8-27a0-442f-96c2-376fb3b09ce2', 'b4011d28-1462-4800-9e99-266fdb8b0f61', 'bc5663f0-1cee-4c7d-91a9-1be6f8267f57',
      'c77506bf-9dce-47bd-bd63-e26f89995ad4', 'c9d1cfe6-886e-41ec-9695-c2c1f34a5fc4', 'eb196995-51a5-4b3c-81aa-fca1948b046a'
    ]),
    ('{business-law-contract,mergers-and-acquisitions}', ARRAY[
      '501c973e-3d51-4c99-a49f-bee42525a452'
    ]),
    ('{business-law-contract,sources-of-finance}', ARRAY[
      'f0f806dd-d3c4-4970-a561-c845a5fd42b2'
    ]),
    ('{business-law-employment}', ARRAY[
      '64ac9be2-8b40-49ea-8aaa-253285c6fd5f', '747959e0-ef6f-47c6-ab9e-403f2d210d14'
    ]),
    ('{business-law-insolvency}', ARRAY[
      '43fbf7c5-966b-42d0-a515-0e35a20fbfc0', '57467028-c6d2-4c20-a801-5b431cc74624', 'd2b39df5-029a-4cab-a814-79734a0971fa'
    ]),
    ('{business-law-insolvency,business-law-companies}', ARRAY[
      '0f5b2ff2-a999-4489-954f-81fccd7f70fc', '4885c794-02d3-4731-a2b0-152c9136d1b1'
    ]),
    ('{business-law-insolvency,corporate-reconstruction}', ARRAY[
      '0eb6b772-9952-4eb8-b6db-47c8e9d99e42'
    ]),
    ('{business-organisation-and-structure}', ARRAY[
      '0169e876-513a-42b5-beb7-19e074a99374', '036b11d9-96a5-4823-84d1-a1a7f6aae60d', '1b72d4ab-f37d-401e-9320-3267e553e30c',
      '3c437365-3c60-450a-afb6-73baaf8a7c0f', '5f9e9f3f-6d0c-4093-90b9-d196400008a4', '5fd6f8cb-aa49-4895-816c-e6140c94ee6a',
      '64e93c09-2e86-400b-bb25-114a2f360bee', '6d3fe2b5-e6ea-4661-bd08-05e5c38c935e', '8eb83e34-b04b-45f4-8db3-15e951bd54cd',
      'a563ec8f-ddc3-495a-955f-6b4ff5e3255d', 'ab23b77a-507a-4547-ba85-402fcb3de841', 'd2a8a416-acd3-46c6-b1bf-c4f485b43ae3',
      'd8b2f409-56c3-4823-a9e7-fddea015f247', 'd965cc9c-2ad3-42d9-8c3c-20ea4c9a403b', 'e90b1cd2-5838-4fed-976a-78a025b88c1d',
      'f0545366-4de6-4bf9-be67-115d36f03c86'
    ]),
    ('{business-organisation-and-structure,business-law-companies}', ARRAY[
      '8b0c0122-03a7-44e4-b7f5-0f8bc9ad3423'
    ]),
    ('{business-organisation-and-structure,operations-and-supply-chain}', ARRAY[
      '9eb1ade0-f897-46ed-a615-aa145ceb9c6a'
    ]),
    ('{business-organisation-and-structure,us-federal-entity-tax}', ARRAY[
      '5c9ddce2-ec78-44ac-852a-ca252bccb5ad'
    ]),
    ('{business-statistics}', ARRAY[
      '0cb297a6-339d-4205-981f-1e4b34a71c3f', '19d4fd7a-bb91-436b-a3e0-1c4df05d11c0', '29eac75e-389a-4dd3-81c3-20c4295ec256',
      '613f33fd-77d2-4773-9ad1-4a5f762af99c', '63b2640d-f1e5-45a0-845b-3c3b82adae00', '72a4e5f8-bd29-4fd5-8bbb-4566c4e2a587',
      '7a94e123-6a3a-4318-9602-4fd17e904745', '97ac6263-ab72-484c-9561-062d8c98f044'
    ]),
    ('{business-statistics,forecasting-techniques}', ARRAY[
      '56a477db-514a-44ec-83c6-1ed650602b4d'
    ]),
    ('{business-statistics,risk-management-and-hedging}', ARRAY[
      'ae1ae826-3ada-44aa-b26d-2a132e34073d'
    ]),
    ('{business-valuation}', ARRAY[
      '05399a0e-2c64-4d25-98e4-cdb477c37e28', '089d9b6e-b099-40ca-845b-4c406ad675c3', '2bc3a9a9-87f1-4c53-b4de-b1890811a2e6',
      '36bee917-8538-4152-848a-30c860ee5684', '3d67e6a3-5ce8-4360-9608-fffc0e8434ca', '409932c4-ae94-4626-9f08-b9bcb98f01b4',
      '4cf9ad77-abc0-4dec-936e-04967e1fbaf9', '5f291fc5-0e6c-45f0-af35-7c177c0eb25c', '6810bee8-08d0-4225-b234-7c68915d3c27',
      '962e398a-fd92-4fbe-92c6-8a56b73c85db', 'b5e89350-e8a2-4506-b185-6becb08fa0f6', 'b68dca24-9f48-4cf6-8445-c30e905384d3',
      'c1035f63-7cb1-43f9-8b7d-266c0200fb93', 'e7a90e5a-e3d3-4615-8741-30ff6ac52561', 'f947a46d-5cdb-4854-bdf3-722e8d86571e'
    ]),
    ('{business-valuation,cost-of-capital}', ARRAY[
      'edb0f6a0-f60b-45db-af52-67ef4d2eddf7'
    ]),
    ('{business-valuation,equity-markets}', ARRAY[
      '8ed712d5-aa8a-4748-973e-f2d690795543', 'eff0ba80-7739-48f8-a982-900bcf02c164'
    ]),
    ('{business-valuation,interpretation-of-financial-statements}', ARRAY[
      '2c061f28-3dae-4a66-a350-6147fa22c6c9', '46e6feaa-22ca-4110-b955-a30331849552', '8b8684bc-1208-4123-bb92-e07194bfd85d'
    ]),
    ('{business-valuation,investment-appraisal-npv-and-irr}', ARRAY[
      'fa7e5058-1a44-4842-8c10-a465b159e5fe'
    ]),
    ('{business-valuation,investment-portfolios}', ARRAY[
      'c5a547a5-a0fc-4ec1-a2c2-aa28f1def3e1', 'e63a96fd-cd84-4d6a-b1ed-adc6010269e1'
    ]),
    ('{business-valuation,mergers-and-acquisitions}', ARRAY[
      '1171b258-e84b-401e-bcb0-f356f3c86da5'
    ]),
    ('{capital-gains-tax}', ARRAY[
      '12083957-ebd7-40be-ab01-8a3d96c3fe66', '5ab4b637-832e-4ab9-ac42-8260374c6c7c', '977b3a87-182a-4068-8210-bb1563a18afe',
      'ca0c1b3d-1357-43eb-bce4-70631f280a61'
    ]),
    ('{capital-gains-tax,tax-planning}', ARRAY[
      'a990a971-d954-4ffa-a5bb-802bee1cefdb'
    ]),
    ('{capital-rationing}', ARRAY[
      '52b61360-8de7-49df-a5ac-23ac7977d77c'
    ]),
    ('{capital-structure}', ARRAY[
      '014b3d16-d52c-43a5-b498-6aaa0212bece', '09571df6-df0c-42e8-9b46-58a6779ea183', '106e6b1b-026b-4501-80fd-5c424f80a840',
      '3d0a9a76-892d-421a-adec-81f2ff525417', '5f714d52-7e9a-4601-9bb4-2757bbf1c8f5', '73161e93-7d34-448e-abb2-c8880d5d6902',
      '80280eb3-d6fa-4147-8394-867fd01e5b4a', 'b6c46a9e-5d49-4e73-a764-57539da6c44d'
    ]),
    ('{capital-structure,corporate-reconstruction}', ARRAY[
      '5f444fa7-dee6-4c50-84de-027eb4349649', 'a67a71d0-8389-4239-aa1c-083329c87f38'
    ]),
    ('{capital-structure,cost-volume-profit-analysis}', ARRAY[
      '953fb534-da64-46de-a923-f580db5d0fab'
    ]),
    ('{capital-structure,dividend-policy}', ARRAY[
      'b014eae6-f2ef-4179-a487-62e085e2b1c4'
    ]),
    ('{capital-structure,financial-instruments}', ARRAY[
      'c4985af0-c098-40c7-ad94-6c71f875f04c'
    ]),
    ('{capital-structure,mergers-and-acquisitions}', ARRAY[
      '61c1b243-e736-441a-83d8-abe0f5645f85'
    ]),
    ('{capital-structure,ratio-analysis-for-finance-decisions}', ARRAY[
      'a02b0fa1-56fa-4fe8-89b1-6271278a4e7b', 'a84bd793-ff37-442e-8c6d-1e2124cabdd1', 'd735da42-9a17-432b-8655-843eab43ec42'
    ]),
    ('{capital-structure,statement-of-changes-in-equity}', ARRAY[
      '403ee3e1-d04a-45a6-8475-60ab448aac90'
    ]),
    ('{capital-structure,statement-of-financial-position}', ARRAY[
      '545f6ffe-e57c-445a-8264-83905c02fe65'
    ]),
    ('{capital-structure,working-capital-management}', ARRAY[
      '8f7da9fc-0f1e-4a80-843f-88c1c5fd57d8'
    ]),
    ('{cash-management}', ARRAY[
      '00c6045f-3f3c-4112-8dab-e0354a39de02', '0416ace1-a04b-4d42-b220-fc1ce470b607', '26999692-cad2-4899-84a6-917352b9f17e',
      '3f6a974a-f2c0-4944-90ab-99eedf52d4b5', '437a3141-a547-465e-b978-08789adede35', '4c6fdcfe-9842-4874-868e-c7b68ad8baf0',
      '5f9bb748-972a-48dc-b28c-65d0f1c8d7e8', '64152eb7-e657-4bfc-b73c-4465b873d7ab', '6ada531a-4bc8-47ae-8838-7e026dc3f1ec',
      '7d60e974-ff04-4957-98d9-c7849622bb39', '914606bf-1d6e-4bb6-8d8a-27c13d1e9e26', '95c7d464-33fe-436f-97bb-91bdafd223fa',
      'a6dfd604-86b1-43ad-9b90-bb094ce252b7', 'd4ce2778-0f0f-4391-b05b-d441c87fa046', 'dd81f863-d0c9-4d0e-9428-63ccdd668501'
    ]),
    ('{cash-management,budgeting}', ARRAY[
      'ea715ced-26d2-478c-9a39-e43ffc2c329c'
    ]),
    ('{cash-management,money-and-capital-markets}', ARRAY[
      '21a22f99-1e1a-4cda-a362-50a82b5b45b1'
    ]),
    ('{cash-management,sources-of-finance}', ARRAY[
      'b6515dd8-e038-4941-80c4-04ff65a662ad'
    ]),
    ('{cash-management,statement-of-cash-flows}', ARRAY[
      'bacc6186-e02b-4272-82ad-558f58dd2554', 'c3f11cf6-5566-4ff1-bd7b-4480340640e9', 'e0fae5fe-b0da-4d75-a753-499508039841',
      'ebe14cb2-5c50-4178-a4de-bf9cac5c1b03'
    ]),
    ('{cash-management,treasury-management}', ARRAY[
      'fb951629-07fe-4345-9568-1a3e381be402', 'fc8ec01b-0b26-49ad-a584-6ce467615e2f'
    ]),
    ('{cash-management,working-capital-management}', ARRAY[
      'c41614ab-ee29-4696-aa27-8f117a75e3d7'
    ]),
    ('{change-management,corporate-reconstruction}', ARRAY[
      'e0e5a4c7-347e-4a72-a3ba-0578909e3ee8'
    ]),
    ('{communication-and-professional-skills}', ARRAY[
      '209e084f-f0af-4634-94b7-6675998c3592', 'd1627927-83fa-43c2-b2db-791171a5eb74', 'e84abffe-245c-48b3-8fc7-7238b335fe4b'
    ]),
    ('{communication-and-professional-skills,equity-markets}', ARRAY[
      'c914cdda-f515-478d-962e-1340ea94b9cb'
    ]),
    ('{competitive-strategy}', ARRAY[
      '2611fd1c-30c6-4079-8583-b499deda8c63', '2e236286-3ac6-467e-91c6-d2614e26e76b', 'f93f9a77-e9f0-4cb2-b979-e29d55619fbd'
    ]),
    ('{competitive-strategy,market-structures}', ARRAY[
      '376c8cf5-197f-480a-928e-b497a5881c9b'
    ]),
    ('{conceptual-framework}', ARRAY[
      '03645cd1-77f8-4122-840b-46cb88c77480', '0463125a-5691-430f-a715-184572519918', '0b8398d0-7f34-4525-bb19-8327d50f38dc',
      '0e960ce7-bbf6-4b71-a4ef-5cc7d70c4e58', '117eea62-f31b-49bd-9530-f74ca82a844d', '323033c4-502b-444b-b81b-f7060969de92',
      '3f4bb840-edd6-4b9c-9ba3-5d7aac3a2be3', '45bc091e-35c0-441d-9221-c43a12a32bbe', '60314c05-e3b0-4469-b217-3280367c8f2d',
      '677be77e-50fc-48db-abba-6016fcfaefbe', '74a9ec7e-f960-412a-a165-7add263b3d23', '7d0daa12-7703-456c-a307-08f23239f871',
      '851b8231-0464-4d91-b0e1-d3011af4dfe1', '92c09042-d44d-47ab-ba17-f934671036aa', '98d06c2c-a60f-4ea5-835b-bc7c51b38637',
      'a05c5cfa-cb5b-41f2-a8cc-44c1bbf32bbe', 'c102a469-feb5-4c3c-b6f3-3c2304c17deb', 'c5d62153-d291-483a-9b81-fc11958ceae2',
      'd441cc7f-022a-40b7-b774-37d238443134', 'e138620a-adc3-4663-8411-45166d261f0c', 'f20efb59-15f0-49f8-9045-8332d707d860',
      'f7510ff5-bcaa-4251-bb33-caf5e23f5da6', 'ffd8282c-f7af-44d9-990c-e6411956737f'
    ]),
    ('{conceptual-framework,accounting-principles-and-concepts}', ARRAY[
      '67469735-72e1-42ee-8be5-c364888ce6f7', '6d4beed3-9ba5-41a9-b362-5ed897e3bdf1', '84353cd1-b609-4e04-a6fb-6d08d12ba502'
    ]),
    ('{conceptual-framework,business-organisation-and-structure}', ARRAY[
      'fb01c114-8235-47b9-856b-2f63803e1c7c'
    ]),
    ('{conceptual-framework,corporate-governance,business-ethics}', ARRAY[
      'd634f570-1800-475d-a66c-8cf11d8d3151'
    ]),
    ('{conceptual-framework,materiality}', ARRAY[
      'faa7000b-c7be-450c-bdbc-0ccbe87f71d8'
    ]),
    ('{conceptual-framework,statement-of-changes-in-equity,interpretation-of-financial-statements}', ARRAY[
      'cb999915-0d49-4908-879b-47deade47efe'
    ]),
    ('{control-accounts}', ARRAY[
      '40c59e3a-b770-43fe-9751-55f25f2dfa27', '5ba7a515-1af9-4a39-9e7e-9c0b8601566e', '8476c49c-ae02-4338-9033-556c9f9ca1d1',
      '92c1bd62-1cad-49b8-8faa-40ebc8ca553f', 'e0fcef0a-ecec-4343-bbbe-bff71af48963'
    ]),
    ('{control-accounts,cost-classification-and-behaviour}', ARRAY[
      '6148269e-7949-4e9a-bb9f-caa4a696309b'
    ]),
    ('{control-accounts,statement-of-profit-or-loss}', ARRAY[
      'c46c4e59-aafd-4816-8e98-9925bc978b3f'
    ]),
    ('{corporate-governance-and-stakeholders,business-law-companies}', ARRAY[
      '465606bc-959b-40f7-a7ab-70a9c1c8b9ac'
    ]),
    ('{corporate-governance-and-stakeholders,corporate-governance}', ARRAY[
      'f72a1549-4382-4eae-9fc2-704eb1fdab56'
    ]),
    ('{corporate-reconstruction}', ARRAY[
      '0537e7f2-b0b6-4e64-b72c-e8b4e3238bbf', 'abdca630-1f3f-4d89-b63c-763d95a65edb'
    ]),
    ('{corporate-reconstruction,business-law-companies}', ARRAY[
      'cc4e547c-de96-4f90-80e0-aeb69ee934f9'
    ]),
    ('{cost-classification-and-behaviour}', ARRAY[
      '0afbdae8-fc34-459b-b984-0f5f7e164680', '127259ca-a4b9-4e03-98be-e761a94a395e', '160b5a97-d9d8-4d56-a959-2ff88659e13f',
      '1dc37090-35c8-4a70-8620-2595e6c04416', '20378710-270e-4e26-ac77-cad426575516', '2b2db0c4-9632-4c72-b6b0-a9625ae092d7',
      '2bba8229-76f8-4baf-87c5-859dfdd1206c', '39694a07-da8e-46da-bc2f-ab9f738b2f28', '3ea7e8e8-c406-4ac4-9443-31d012bda380',
      '41227a34-925b-4f3b-a78f-fb14aa79fca7', '449742af-114a-42db-9f05-13ff7953827c', '563bc4b6-d3de-491d-b379-db385aad24bd',
      '576d938a-62f5-4a4b-96a9-700dfdc3aa21', '5e6579db-7c47-4f8c-9660-c9d0cf39fcc2', '5f51488b-062f-4ecb-babe-525575ac19e2',
      '663655db-baa3-4fff-a5de-bbbbc2024e4e', '6fddcb48-e61e-421d-a85a-508b3e5ceedc', '7b96d7ad-966c-4866-99cb-38d61bcc77ff',
      '7d1e069c-7cce-48d2-9e19-bdc362a5926b', '7df712ca-e942-490b-a8c0-4115d0cc799a', '7f9fa203-3e3d-4d5d-8eff-c872012c98f6',
      '8da7652b-e5cb-4ac2-b0ee-67edab8d1ac3', '90b66d8d-b394-4b71-8ab2-e6f24d555399', '9bf501ad-74a5-4c4e-aa3e-a63fa28b86d2',
      'a76ad812-f58d-46a7-9b8e-42d68f35122d', 'ac15ba57-e0f7-4e68-b3fc-bc063bb4cb72', 'dc2323df-b9c9-4e25-a400-8287eb885210',
      'dc2c9b1a-d4ce-4f12-ac68-f283b329976a', 'e149f7c5-a906-46d1-bfee-edd611a639ba', 'e3b476d5-1ece-4523-8fb2-d72a934f2bb7',
      'ebd49d8a-5397-4dc2-8bbf-cbf45fa4721e', 'edc7feeb-d52c-495a-8298-e238abd0659b', 'eef6e978-46cb-4c06-9798-9555acde45e5',
      'f59429dc-fa2b-4f66-980d-f1370cb7957c', 'f824ea8e-332d-4d1d-baae-0e11a0485d0e', 'fd6b4187-4f07-411f-9666-b89ab2d6650c',
      'ffdc2dff-6921-4832-815a-83da965d5105'
    ]),
    ('{cost-classification-and-behaviour,books-of-prime-entry}', ARRAY[
      '3167460e-42f0-47e9-9a43-bab3767abde7'
    ]),
    ('{cost-classification-and-behaviour,budgeting}', ARRAY[
      '7ee3fe03-661e-48c1-a2f1-3945af3f892a'
    ]),
    ('{cost-classification-and-behaviour,divisional-performance-and-transfer-pricing}', ARRAY[
      '7f5a7037-0034-44ed-982b-46965befc0b1'
    ]),
    ('{cost-classification-and-behaviour,double-entry-bookkeeping}', ARRAY[
      'cd1b3047-0c5c-4646-95bb-7b484b22c320'
    ]),
    ('{cost-classification-and-behaviour,forecasting-techniques}', ARRAY[
      '4e4b9705-6899-47fb-85e0-65c27b32b674'
    ]),
    ('{cost-classification-and-behaviour,information-technology-and-cybersecurity}', ARRAY[
      'b4333db6-a1fa-4a12-a103-eee3f658f190'
    ]),
    ('{cost-classification-and-behaviour,materials-and-labour-costs}', ARRAY[
      '59f5e2b7-8eb4-42d1-a3bc-6c5db9193661'
    ]),
    ('{cost-classification-and-behaviour,overheads-and-absorption-costing}', ARRAY[
      '9d1ad3e5-afa6-4295-8fe4-1e719755dc75'
    ]),
    ('{cost-classification-and-behaviour,performance-measurement}', ARRAY[
      '609fabf6-1667-45c4-8fda-ad291d3fdfa4', '66d6ceb3-e3f2-497d-b670-55fc44783355'
    ]),
    ('{cost-classification-and-behaviour,statement-of-profit-or-loss}', ARRAY[
      'd858f207-c1d0-4d77-b6ee-e7fe4494f299'
    ]),
    ('{cost-of-capital}', ARRAY[
      '14542fcd-d3f3-47c2-8ad2-12eda322843a', '5daf25b0-c321-4db7-9c01-b11f0b5383f5', '6904ca29-473c-4f90-a038-3347c6bfedab',
      '86fff99d-b32c-4a6b-b43f-8833f2f01534', '91fdee66-f1cf-4f83-adc7-eb189040c7f4', 'e40b7c6f-8ea4-495f-b3e6-dd52c803a814'
    ]),
    ('{cost-of-capital,capital-structure}', ARRAY[
      '77a34904-35f4-4e6d-ae93-1e0461307bf3'
    ]),
    ('{cost-of-capital,investment-portfolios}', ARRAY[
      '31521522-b95d-49fb-992a-e1c4c3f351fe', '3f9e5399-b95f-4735-9a64-43e8642425c7', 'a7e740a9-02ad-48d4-a86c-39d6ed329193'
    ]),
    ('{cost-volume-profit-analysis}', ARRAY[
      '09ed10dc-4d13-4fc5-933a-f61bff49ce67', '101cc7c7-f446-4d7e-bd80-f7627ade6593', '84e026f7-ac66-4779-9aa7-2464b2170980',
      '8fade15d-ba35-46ce-be06-7b6bf88127e3', 'ce943afd-9424-4958-b1d8-b6906d034d46'
    ]),
    ('{cost-volume-profit-analysis,cost-classification-and-behaviour}', ARRAY[
      'abffec73-a8c8-4243-806d-07281b6212cf'
    ]),
    ('{cryptocurrency-and-digital-assets}', ARRAY[
      '1c21b9de-d76a-4fd7-aedd-e161f997575b', '2a264157-cfca-44d1-acc1-95dd35cdd7de', '86b977dd-6a40-4d2a-856b-70bf3b28895e',
      '9993ba65-e3f7-4803-a0f6-9364c9745602', 'cbd3237d-a8c6-4daa-a4ca-743b0f99d0c0', 'f0107d34-b605-4538-8bc6-67522bfbf7e2'
    ]),
    ('{cryptocurrency-and-digital-assets,information-technology-and-cybersecurity}', ARRAY[
      'a27e8e99-1e50-42c4-91a1-02d5883987ef'
    ]),
    ('{data-analytics-and-ai-in-business}', ARRAY[
      '0b586c03-2445-4dfd-a4e8-2d9b4552560f', 'b745f839-d3a1-47da-820a-163573342392', 'c6603c90-5e33-42a4-88e6-a7879c20a9c3'
    ]),
    ('{data-analytics-and-ai-in-business,communication-and-professional-skills}', ARRAY[
      'c866a3ec-417f-465e-bbc5-d86e1aedbedf'
    ]),
    ('{data-analytics-and-ai-in-business,digital-transformation}', ARRAY[
      '8e0c5e2c-d1db-41cb-9e7c-6aeb3e40f133'
    ]),
    ('{data-analytics-and-ai-in-business,information-technology-and-cybersecurity}', ARRAY[
      '4e8549a4-09b9-4afc-8243-c77a20247564'
    ]),
    ('{data-analytics-for-management-accounting}', ARRAY[
      '0a7745be-d795-4264-bc5b-196d9e4409cf', '130e9788-7411-480b-9141-2558c7e958be', '1aaf418e-2101-4298-83d1-c1c7e3fa79df',
      '1cd80c69-68f7-4931-8a60-1bc97c8afea4', '30aed91b-fc2f-4976-9d5d-b9074eb10da6', '37a9a848-79ec-445a-bd1a-444ffa829dc8',
      '4018ccdf-bc51-4ab2-ba1a-bcc8f46d62c2', '461f131b-efbb-483d-88cb-b0420239f74a', '5b3b8e4a-ff3a-4337-a916-658a8d188247',
      '820c4fa0-e6db-4f7a-bf7b-f31fadad9210', '88dc6241-2ede-4683-9792-a5983ded3d94', 'b3ccb1cd-d9a6-4f0d-99bc-f9043adcfb22',
      'd1130acd-b5eb-4bf2-a31c-0e6dba6b4d89', 'ec16a6f6-71b6-432a-ba3d-ed7f2d33303f'
    ]),
    ('{data-analytics-for-management-accounting,budgeting}', ARRAY[
      'd0c9bf8e-907c-41c9-aaa5-53345411a8d5'
    ]),
    ('{data-analytics-for-management-accounting,communication-and-professional-skills}', ARRAY[
      'f92ab055-2b3d-40a6-9c24-3ebde5461f29'
    ]),
    ('{data-analytics-for-management-accounting,cost-classification-and-behaviour}', ARRAY[
      '63b6ebaa-faff-4e71-b9ad-dd3b3be1b7f7'
    ]),
    ('{data-analytics-for-management-accounting,cost-volume-profit-analysis}', ARRAY[
      '6aec27b5-9677-4e77-b237-9235e353b42c'
    ]),
    ('{data-analytics-for-management-accounting,data-analytics-and-ai-in-business}', ARRAY[
      '3fc9a9d6-fd39-47e4-b75e-38479f62748e'
    ]),
    ('{data-analytics-for-management-accounting,performance-measurement}', ARRAY[
      '25482b6d-5c44-4681-9d5f-a00b89ac3c13', 'c5d7644f-11ed-4ba7-80a5-5fa8b6595ca7'
    ]),
    ('{data-analytics-for-management-accounting,sampling}', ARRAY[
      '764cca6e-745f-437a-a462-7db8a06fe8da', 'f7f44a59-b2c0-4f70-a43a-1fa51c7e20b5'
    ]),
    ('{data-analytics-in-audit}', ARRAY[
      'acbf9ded-0f8d-4c6c-ad2a-2a3aff111bc7'
    ]),
    ('{depreciation}', ARRAY[
      '10048ccf-0faa-49ab-946a-99260df1ad1b', '13c9a17c-730c-4996-bbe2-83a9667bc610', '3e048bdd-8fd3-4c7f-b177-417499154ff6',
      '46bddc37-b1d4-4016-a9f2-3b3d2e34a145', '4ec934b2-65a4-4f99-a59c-4ec4a69dd25e', '5cd9d823-48a3-47b3-a688-d79e140051d5',
      '5f374793-702f-4841-8aae-35fb17fe328b', '5fd4958d-5448-4e2b-b794-f7291c690bd6', '79b1d38d-f0fc-4fac-b3dc-5092ffa1aca4',
      'aff3b0a6-f8b9-4dce-862c-cc81023505f6', 'b38028ee-5fb3-47db-9f2a-3b449e0e52e6', 'b6728173-e096-4a1c-988d-67b16ed9b14a',
      'beb8e3e4-42c7-4038-a832-d4e30cf74894', 'd4c69e7d-6384-4536-bab2-f8c0f12d1768'
    ]),
    ('{depreciation,property-plant-and-equipment}', ARRAY[
      '270aafbe-f20e-4eaf-b64c-0452b2d504f4', 'b9ad8bbc-b692-4327-b8c1-43eaf8e65007'
    ]),
    ('{depreciation,us-property-transactions-and-basis}', ARRAY[
      '9abe8e6e-4aa9-47c6-aa18-093e8511885b'
    ]),
    ('{derivatives}', ARRAY[
      '016285ff-0c17-40d2-90be-e22837a7c9d6', '060a00cf-70b3-493d-bd4e-23cd4ec1de39', '07293415-96df-492f-afc4-b3a1c25cc62c',
      '07fd2079-1df5-40d4-94df-b1b3ddadb93e', '19cff262-a323-4715-aa36-4d20e48b2c0b', '1f4fb3de-e208-4539-a51a-5e8088aefcbc',
      '208cb9cb-e7be-4753-a0d1-c1f282bb33f1', '2a89df06-d056-4a46-9cf5-c8ab78c9c9dc', '2b0c8d54-339d-42ac-b949-33418fb4d623',
      '3aaae4d6-3ce4-45c1-a37e-b4b0f812c441', '41cb791b-47c0-4590-a6c5-f8e29b96e4e8', '46a2be29-66b6-476b-a698-9bf249c6be1f',
      '536b125f-8f76-42df-9500-fff621a9d840', '59b2c47a-ad3c-4bc1-95ff-2071aeec65f7', '5dcafd78-b094-4072-be1d-397f34173168',
      '60f3d043-3797-43e6-801a-926e43e4d3c3', '71faafdc-4845-47b2-9dfe-0e508954b1a8', '80cb07c6-f9f8-460d-ac06-bcd3eb345ed6',
      '89172be3-d5a4-4c4e-9525-3680d20c4b63', 'a7a11157-cb55-4b6e-b70e-cdc0dcb6e06c', 'ae77a07a-3dc2-4e03-92f8-7ee595096eb5',
      'af11adb1-1ba2-42a9-8b6a-4fc1d48edc9e', 'bc00ea5f-adf7-435d-8db0-f6088c469161', 'bc5f9673-7da8-44a0-8ba5-abdf1e705486',
      'c932c26f-798a-48ab-9db0-1ba9836b3273', 'c9c9f651-b69d-4a04-8f9a-b2dcc3e3475a', 'cb0f78e1-9ee3-4d93-a9fd-c2766a4e92bb',
      'cb12c236-7b75-4527-b0d0-95916508d582', 'e8e5f942-94ab-4171-9aed-cd4a72c5d69f', 'eba0e912-a830-45e3-aece-ef9cb5a0a187',
      'f8bb4d7b-a1d9-4a09-b17d-aee07bbe6933'
    ]),
    ('{derivatives,bond-markets}', ARRAY[
      '9ea7540d-6868-480d-92b1-8c9f98d9871e'
    ]),
    ('{derivatives,equity-markets}', ARRAY[
      '48338177-5cbb-4cb4-8c3b-31be86cfff0b', '6e3966cb-0535-488a-b712-d68210100b68'
    ]),
    ('{derivatives,foreign-exchange-risk}', ARRAY[
      '7ac95856-031b-41f5-b44f-885f69e4f109', 'de6c4dd1-b5b3-4a0a-a796-d04cf172669a'
    ]),
    ('{derivatives,interest-rate-risk}', ARRAY[
      '3af04820-a2af-4353-9e03-bd87bac3aa1e', '5a92c0b2-6d0a-47a5-9522-293dbe5c997f', '6943fedb-cf3c-4384-8e37-3423e9d5ddcd',
      '94f26d81-09c1-4603-a741-e6c7c14771fb'
    ]),
    ('{derivatives,investment-portfolios}', ARRAY[
      'a4dbfdfb-8ecf-41fb-88b7-36aab6fd781c'
    ]),
    ('{derivatives,risk-management-and-hedging}', ARRAY[
      '30b6c973-0b6a-45e5-878a-7b50a11bba0c', '3f5b760b-c2e3-4d70-836d-703952873363', 'eda1d93a-3b0e-4922-a9a4-526560d11397',
      'f1e55de5-6b33-4149-84c8-78a62fb21afd'
    ]),
    ('{derivatives,sources-of-finance}', ARRAY[
      'a1db7891-b9af-4cd9-bcf0-a6ba7709c41f'
    ]),
    ('{digital-transformation}', ARRAY[
      '6fac9532-3c99-44a6-93ab-5649f308b972', '89efb801-b212-4cca-8f66-ed1fecce5135'
    ]),
    ('{digital-transformation,microeconomics}', ARRAY[
      'ded65eab-f99b-4f54-a35a-93a3072323a7'
    ]),
    ('{dividend-policy}', ARRAY[
      '08a5d062-7eec-460c-9f17-aff6e1af3c12', '214d4000-ffde-40f2-ba6a-5a6d04c5e4c7', '245aa534-f4af-4c90-860e-c76040377277',
      '4600589f-6ed6-413d-828d-9f9c0cd6de32', '57609939-2241-442b-83ce-6c315ae478d6', 'e002aece-afb5-4cf0-a793-f7290ed6a845',
      'e1c3fb55-37c5-4f01-99f2-c38ad52c2d09'
    ]),
    ('{dividend-policy,equity-markets}', ARRAY[
      'fa687e39-18a3-445b-853e-0a499969ff47'
    ]),
    ('{dividend-policy,statement-of-changes-in-equity}', ARRAY[
      '1f446a12-3bd8-4226-aca8-a3072aadaf66', '858bb22f-02c8-4f48-aea6-50518257af1f'
    ]),
    ('{divisional-performance-and-transfer-pricing}', ARRAY[
      '15660962-768c-4fbb-aff0-36fb19ad908e', '2efbddd2-14f2-4262-833b-9edd597e8af6', 'fc39b4f0-e849-4c85-b0b8-7b88c0ebf9ec'
    ]),
    ('{divisional-performance-and-transfer-pricing,performance-measurement}', ARRAY[
      '178521ad-8cd7-4c95-a9ab-27b20deae0a9', '5e15012a-4beb-48f5-805c-b9eb3543c8dd', 'b6972785-c106-4b8d-8c45-a5bbafb6e9b3',
      'bf8d9226-76b7-4c52-bf98-47ea73b6cb66', 'd4407e83-ddba-4a11-b42e-511678762ba4', 'e6626b25-723f-45f2-ace6-65178916f2eb'
    ]),
    ('{double-entry-bookkeeping}', ARRAY[
      '0051338c-2341-4f75-9808-c5c16e26ae8f', '05b3b842-b22f-452f-88d1-5abdce6e62ff', '08930ab7-6d41-494e-a93b-ef18a7501b41',
      '0b623054-499e-41bc-8b06-0d4ac3229095', '0c5bac1b-6c11-4118-804f-4128aad39bbc', '12ba7826-8cd1-44c5-aa18-f4a110ae4318',
      '1fc26ec1-0b94-4e5a-8c4f-132eaa1fc0e3', '2116b0a2-31a5-43a7-b173-c8f1b085b985', '273ba8ff-4a9b-4e1f-b2d0-19fe4797f0aa',
      '27d115c9-ebbf-44de-8924-7ee7159166da', '3879b2a0-6dce-4b03-aec4-e8609d2e656f', '402d8afc-99ec-488d-9fc2-264fc1538389',
      '461a7642-f4b9-4087-bdd3-07b12b77c502', '467ab009-eca3-4f9b-96a2-793d648aee13', '56fcaa23-f92e-4825-b62e-b2f27c231789',
      '66c27b07-2121-4dbd-be27-343eb2a992a8', '6a2ae569-fceb-4df9-a7de-26fbd165ddf9', '6cc60910-0106-436e-b10a-0635628f319a',
      '6e66808c-e096-43b8-9cb1-e9eab9ac259c', '7386c82a-51ef-4c76-b332-95fd1db3f61d', '76718033-86a8-4dec-a46b-d0f233880995',
      '815094a8-0df0-4c56-bf46-4714541025ce', '87cc1440-82bd-4144-a6f1-391a56cb6a2b', '8c32404d-0951-4834-b393-a6eddd8c6864',
      '97788ff1-77fe-4a17-91df-09aba5b8686e', '9d5d4ca3-67a9-4467-8331-637341d9f170', 'cd5d3a53-11c7-476d-a6e5-a95f70ca21d1',
      'd88fb52b-371d-4216-8bb4-4580fac61cbb', 'dd013648-5be8-4ab1-8e8d-ce6c77d771b0', 'e4e7e1a9-77f7-4575-9e74-be3ac2ff3d8f',
      'f3b95cee-83d5-4af0-b91a-64c00ad4d883'
    ]),
    ('{double-entry-bookkeeping,books-of-prime-entry}', ARRAY[
      '06b7d8b7-fbf6-44e9-b54c-d709722538de', '3f35c1e5-a19b-4c16-957a-2a0beb207e33', '534ee686-1a1c-473c-ab80-feff9f569c2d',
      'cff1f945-6efa-44de-930e-7213b24bbfe5'
    ]),
    ('{double-entry-bookkeeping,sales-and-purchase-ledgers}', ARRAY[
      '12348cfd-d5b1-42cc-a27d-6f0388a56ab8'
    ]),
    ('{double-entry-bookkeeping,trial-balance}', ARRAY[
      '5a69e5e1-d826-4c61-abea-d71a667ae3ce', 'db670598-44b5-43f9-a885-7557a3eea3cc'
    ]),
    ('{earnings-per-share}', ARRAY[
      '182bab1a-8ec2-436c-a9a1-4b4f68b7913a', 'd1c52729-7a98-4cae-8f3a-0a2d96ba6158', 'd2c6ff0b-0f73-44ad-b1f2-6047fc1d98de',
      'e263c4df-814c-445d-b85f-e65ec1cedf67'
    ]),
    ('{earnings-per-share,interpretation-of-financial-statements}', ARRAY[
      'd9003237-415d-4334-97c4-a1502c69bee7'
    ]),
    ('{economic-indicators}', ARRAY[
      '01e26834-387a-4ccd-bc99-ebe964e874d8', '22af3e28-14e9-45ed-b415-ea600cac2759', '39ceab46-495e-47be-b329-1b62a634b1a4',
      '411265b7-2623-4771-a340-4ce5f72e347a', '5eb3ec15-8f10-4ecc-8f31-e3082be79d05', '637270e0-5265-43c4-86f2-6139566fbca0',
      '719b0864-534b-499f-8435-ffde1e5e95d9', '71afe663-243f-4e7e-b44a-8190aea2b9cf', '75c9cfe5-7afe-4e31-b8a3-81e363d8b603',
      '8a484a44-acb0-4db6-a23c-be4b796aedfd', 'ce30b97e-6dd2-4b89-b2e2-7b44f55e8c7a', 'f5a0d92b-655b-4cdf-9307-db7505bf624f'
    ]),
    ('{economic-indicators,forecasting-techniques}', ARRAY[
      'ce881b91-d0ca-4e3c-8547-8846c07ed4a6'
    ]),
    ('{economic-indicators,macroeconomics}', ARRAY[
      '3e9fa243-f59f-4a17-9610-f186e08288a3', '5a2f1d89-669c-4076-a07f-9818d4d5fde8', '732a4019-f727-4ead-9687-c932a2794b50',
      '81078fb2-e5cc-49d1-bfcb-f00eb1e5b8b9'
    ]),
    ('{economic-indicators,monetary-and-fiscal-policy}', ARRAY[
      '37d0f4ca-ffc8-43d3-a949-ebbdd46bd92b', 'fc2044d8-0501-421e-abaa-ad4d89db49fb'
    ]),
    ('{employee-benefits}', ARRAY[
      '06c4361e-6a24-4206-b9d9-1f738cf13326', '4864a123-6324-482f-9a77-91ac251f9756', '6533750e-a89b-479f-8535-c90a6989f379',
      '9510e23e-dbe7-454f-8dba-1669b7c823a9', 'ee75ea34-4a22-4a7f-a1f5-670c590c766d'
    ]),
    ('{equity-markets}', ARRAY[
      '00a2647d-f6de-4aaf-90c2-19e61242cca7', '0d1a18e5-cd31-49e1-b195-a3f73dca91bf', '0fa6e69d-6975-4339-9e16-67147ca67472',
      '1a86add8-50b8-4d34-ab19-4e5d22ce2a40', '1e762be6-4340-4e36-84dc-f6776beefedf', '206d0dcd-6b85-447d-8cef-32daa8738c02',
      '2274b1be-ac2a-4d38-8754-d6b58d511ba8', '2c88d888-7c22-4872-8364-f3e87d529d6a', '311a991a-fdb4-4d8d-946e-41c7e134098a',
      '36732c20-0e23-4565-8c77-3a58fd2d9ec3', '4a4f2f47-52b6-4604-897b-69494d283884', '57750894-d895-4a73-b8d8-32ef29bbf37f',
      '57ed2511-d33d-4854-9d75-a863ace709ef', '6e070a44-ef88-4767-90be-38804ccb8b2f', '736b25fb-846c-413d-90cf-05b9de9ff9b3',
      '783146a7-e507-4ec5-82c7-cc772d5fd334', '7ba736c9-f038-4610-b517-45defd5e6ae9', '909424e5-165c-4217-942d-f1c888ae9bdd',
      '993d6fbd-df37-43ab-a149-65fa68dd9537', 'af996fa4-52fe-4b16-9358-09ed768e00a5', 'bc0dd660-536d-46e7-a1ec-4ec17fc6e7a9',
      'd0170927-5895-4f20-ac61-6e61c5244f11', 'd889fd4a-5578-49bf-8d9f-dfec3d5f187e', 'dc7ad950-1b14-498b-b04d-4ef33b43d507',
      'ddea7f2b-ff76-408d-8a91-45c79e2a30ad', 'dfcbb950-1ec4-4659-afee-d4a0011caf60', 'e12e386d-642c-4dc5-8410-d45ef48f6de4',
      'e8df38cf-2e79-4819-b786-b6280ab07f0c'
    ]),
    ('{equity-markets,business-valuation}', ARRAY[
      '276f3038-df42-4a83-9dac-3bb434d12119', 'bcfe521b-6c3a-4c4c-8ce3-590b6f4047e4'
    ]),
    ('{equity-markets,dividend-policy}', ARRAY[
      'ebed93c2-fe48-4115-8876-190044552729'
    ]),
    ('{equity-markets,financial-markets-and-institutions}', ARRAY[
      '7979202a-ceee-41ac-a1b4-01dacadf71ec', '7d1546f9-3600-44bf-ba40-40150e0ee0a6', '830492e2-ec32-43ad-8b7b-98da9bb24826'
    ]),
    ('{equity-markets,financial-regulation}', ARRAY[
      '128c72ed-d8a1-4b7d-a462-540e718686f0', '153aabcc-fad2-4ba4-818d-01a008449889', '9e7997b5-5275-44a0-82b4-1f104495789c',
      'fd355199-9a51-4231-9560-45dec01702ab'
    ]),
    ('{equity-markets,investment-portfolios}', ARRAY[
      '1abfa7b7-c99a-4053-8f80-8133155cdfe6', 'd148f622-f608-4f1f-b5cf-ae720e92b8ff', 'ef82ab92-0f0a-4b5c-9412-a251b249a2ff'
    ]),
    ('{equity-markets,market-efficiency}', ARRAY[
      '2dec0db0-3435-4e89-8d6d-df56efcd6b5c'
    ]),
    ('{equity-markets,sources-of-finance}', ARRAY[
      '264d2e98-8752-4601-982c-f8b56f8a8058', '311bc8bb-f709-4294-ba11-adf0f38ce6d3', '57cf425d-b6a0-4866-815b-6c008a89e6f3',
      '68378285-2f49-4642-a2a3-f549670d954c', '835918a1-814f-41e4-8e29-4802e7bd98b0', '92e02f20-0517-457b-9d81-24ff48cfc59e',
      '9e181663-18f6-464d-9e45-b149541bd3e6', 'b531a532-0cd6-4d74-9d09-ee0d2c705625', 'bb74f5ef-df8b-4ba4-81f3-3355acdcda0e'
    ]),
    ('{events-after-the-reporting-period}', ARRAY[
      'f31c88b8-b8ba-4b7c-bd48-79d765d33b8c'
    ]),
    ('{financial-instruments}', ARRAY[
      '1082e907-2151-4e88-a487-38d322eddb1c', '293ca434-65fb-4477-a81b-fa564a02d582', '2e5b8e91-f090-426e-ade9-897cc3a16bc6',
      '33362ed0-afa5-4689-ab07-ae1367118300', '3f1d57d5-d357-4ab5-b511-4c505f3d72c2', '48a19eb9-1dc3-4d77-87f9-29129131271d',
      '4e05a87a-f336-47c7-bbb7-6a75c3450f2e', '5dc2f09d-bcda-4001-ab8a-f7b993b5068b', '7d89e845-bdc3-4f55-aa31-684054a7621c',
      '862e3e87-9e20-4fb9-8b7d-d928f93c0e51', '957771fe-cc66-4068-a721-7346e7cd8b5b', 'a1b5f411-13b6-49d9-96b9-4446f768074c',
      'a2c687eb-9d85-4394-a27b-091255ae744f', 'a588c0e5-838c-43d1-b549-81f6c6f5fa89', 'af296380-a1b9-4fd5-a544-edf8384e12da',
      'bcd7365d-d70f-4f8f-ba8c-73bfef549892', 'd082edeb-591c-488c-8ca3-ce2f181452c2', 'dd2cce27-18db-40ec-bf9f-81f70c8cb193',
      'f286297b-1f00-4aac-a501-fe2151e78c03', 'fa5329eb-0b96-4fce-b1a5-1d2593ba2f50'
    ]),
    ('{financial-instruments,bond-markets}', ARRAY[
      '80f60f35-727e-4d65-ad2a-cfd1223e019b', 'cd99e3f4-76f9-4607-a820-740cf64a9bf5'
    ]),
    ('{financial-instruments,conceptual-framework}', ARRAY[
      '7e687839-b314-4e2e-a236-369f8b187d39'
    ]),
    ('{financial-instruments,derivatives}', ARRAY[
      '0f03ce91-a2ec-4c76-b493-5e5910cc05cf'
    ]),
    ('{financial-instruments,investment-appraisal-npv-and-irr}', ARRAY[
      'c3973f2d-8b36-4acb-94be-339162b6e088'
    ]),
    ('{financial-instruments,risk-management-and-hedging}', ARRAY[
      '030cfa14-3d1c-4086-a4d5-a0c609aee79a', '2d8b1a65-8c7c-41c6-8884-314e1a6cf12c'
    ]),
    ('{financial-instruments,sources-of-finance}', ARRAY[
      '69b96f8c-6cdb-4712-a91e-567aa1f0a0eb', '8b5d93bc-3711-4df7-b6e0-97c303b625af', '97ff6295-0097-4bd2-a01b-c02c12248361'
    ]),
    ('{financial-management-objectives}', ARRAY[
      '25b4a1a8-8433-4597-bd38-abed25055f08', '5fa7bd00-5939-452d-bb0f-67be6a5f4cf1', 'f16a0981-4dec-4d0f-a2b6-942f387c8df9'
    ]),
    ('{financial-management-objectives,corporate-governance-and-stakeholders}', ARRAY[
      'cd33af70-2918-432a-8698-ef41da28b128', 'e52c887e-207a-4663-a682-dc7c6e331804'
    ]),
    ('{financial-markets-and-institutions}', ARRAY[
      '04c5ccb6-4ef2-4c33-939d-94c4ee0bf0a2', '142a23e8-2fba-4421-abf9-bbf7eeece10a', '1af535fc-e75e-45ee-b27d-b17ce9d6e951',
      '2080b92d-9eee-4c61-8f15-aa34a016eeff', '27dd49b9-378c-4d84-8116-4e30a5b30f30', '29770343-9776-4f78-9c4f-74ddbe6e62ce',
      '2dde360a-1fc6-4415-b83b-c35c564659ce', '2f6ec78c-504f-456b-aaa0-9928c815697d', '335b91de-41e4-4a5e-8313-0bcbfba3c03e',
      '444febaa-352f-4451-89c2-1854c3df8b60', '499e77c5-cdf9-4ea9-a872-5dc62dbe2f06', '4a7671cd-e172-4ff5-81c9-8aabf8d4ca97',
      '4dc9cdeb-4c18-41bb-8902-b65d9e585c94', '63e3c55e-0e14-4be0-b8a0-185162565e7c', '6815b45f-c121-445d-ad97-ecb3416c0858',
      '81fd9179-0d6b-458f-8a78-8b7fdf53e14e', '8c0edaf8-2334-4b63-ba55-41c2326d8a09', '99490057-8517-4696-bde7-ae301a260113',
      'a4086338-73e9-4768-8243-ad1076b46364', 'c6d8e54f-9410-486b-b34b-239f0a153855', 'd7d946fc-b952-40cd-925a-229b22448d24',
      'dfc0b515-47c5-45ae-84eb-492114503fe2', 'e6033ab6-c547-4752-a344-ccdde53f4996', 'fb70e9b2-2dfc-405e-88b0-d55c081d8c0f'
    ]),
    ('{financial-markets-and-institutions,cash-management}', ARRAY[
      'd61bd796-4727-4a5b-b475-02ad4a5c07fa'
    ]),
    ('{financial-markets-and-institutions,equity-markets}', ARRAY[
      '9c04f92c-eb7c-472d-bb8c-56d5330da17f'
    ]),
    ('{financial-markets-and-institutions,financial-regulation}', ARRAY[
      'b19373ed-b23e-4fae-a346-34faf40c134b', 'd1320ed7-a040-48da-b8c4-005e5e471900', 'ee670e2e-82e4-49eb-b63b-98db65144155'
    ]),
    ('{financial-markets-and-institutions,information-technology-and-cybersecurity}', ARRAY[
      '3924a7b0-6515-4b67-abef-2e871ad18664', 'dd7f2b14-59d2-415d-adc2-cbaf0e165c5f'
    ]),
    ('{financial-markets-and-institutions,money-and-capital-markets}', ARRAY[
      '39f5b396-48e9-4648-a2f6-44998a592807'
    ]),
    ('{financial-markets-and-institutions,sources-of-finance}', ARRAY[
      'e68ea01f-5159-4988-8d18-83bfc719745e'
    ]),
    ('{financial-regulation}', ARRAY[
      '03f1a019-ecce-46da-943b-89ede72e4220', '04e68af4-8f7f-4aa0-a0db-86a15b7a1fb9', '0b58c3e3-f02f-4817-9f29-0c14e9521c95',
      '21dc42cc-4d24-49c3-9979-67551bee3e77', '22fee93a-b168-4a35-a5fa-0b5abc7f3c86', '4203afdc-3d94-458c-ba34-a81a823d12e9',
      '780355fc-9dd7-4e4f-8826-efad27520cb9', '7f0dd66b-6a15-4b45-815a-c3c032e04d58'
    ]),
    ('{financial-regulation,equity-markets}', ARRAY[
      '3f32c8e9-31a7-49e3-94c9-f569f4e1d9fe', '7abcceee-61c8-4a0d-a933-46ce1bf4056b'
    ]),
    ('{financial-regulation,financial-markets-and-institutions}', ARRAY[
      '8d0c080a-e96d-4cfd-a195-820c5baea0ef'
    ]),
    ('{financial-regulation,macroeconomics}', ARRAY[
      '3070d7ff-6a2e-4065-b8d1-74639cf2fc52'
    ]),
    ('{financial-regulation,monetary-and-fiscal-policy}', ARRAY[
      '7b99c3d0-3b6f-41f6-a7e1-26cfb88b98b2'
    ]),
    ('{forecasting-techniques}', ARRAY[
      '0897a592-1064-4ee4-95f8-0015b3e4e38e', '12c43b69-9211-4313-b646-b57c260f97dd', '21d1b0fd-e863-4ea4-975d-a9c237b583c9',
      '2907e036-ce98-4bd3-8ea6-a3b3ffd4cbc6', '72a14c31-b361-4590-b363-6dda1f98a943', '77034606-890c-4bbf-adce-21569a6237aa',
      '91588210-7624-404f-8bae-1700c1fedbd4', '96460ccb-0b2e-4e01-be71-3e0429ad4dd6', 'a1a7fa1b-6191-4740-999c-adb065c48c30',
      'a23d77c9-dfbc-418f-9308-8bc89d13d9d3', 'c072f301-1393-43ed-b543-38d6f120b545', 'e2d2ff60-877c-4589-b5ea-e42bb240d720',
      'f7944ed6-f3a8-4e43-b170-1abcb1148a33', 'fd258424-cac5-4fb7-a590-df78a6ee6967'
    ]),
    ('{forecasting-techniques,business-statistics}', ARRAY[
      'ae33f975-f20c-4e74-836e-ae31e9b8027d', 'd5f8763d-4e02-454e-8bda-35bc8bf523e6'
    ]),
    ('{forecasting-techniques,business-valuation}', ARRAY[
      '1d6d636c-74a7-4310-8b3c-e5802c1a6025'
    ]),
    ('{forecasting-techniques,cost-classification-and-behaviour}', ARRAY[
      '9c6bfe4a-2bb4-4afa-b4bb-3099382b39cf'
    ]),
    ('{forecasting-techniques,performance-measurement}', ARRAY[
      'c8ed42e9-0c08-4bcb-ae88-2cb8a06bae6d'
    ]),
    ('{foreign-currency}', ARRAY[
      '619f308e-5914-46b0-9acc-382baf076703', '741797a9-4912-48a4-ae6b-5b7e3da5e43a'
    ]),
    ('{foreign-exchange-risk}', ARRAY[
      '34219c93-9183-4971-a74d-0d54767af9fe', '3b8c1c3c-7606-471f-83a7-e10d79f55bf7', 'aacd1f3a-bd65-4b8c-b6dd-c2d270f71c42',
      'b6ed7e3d-4b69-4dc1-9c2f-80a33659a815', 'fa6034a1-33ea-4b4f-9efd-8ab37f2fb701'
    ]),
    ('{foreign-exchange-risk,cash-management}', ARRAY[
      'f5768012-c5d6-4007-915a-f6ead4ebd260'
    ]),
    ('{foreign-exchange-risk,foreign-currency}', ARRAY[
      '465c8246-cbc7-4b71-bc58-d0506f2e098e'
    ]),
    ('{foreign-exchange-risk,international-trade}', ARRAY[
      '200f9403-296b-442e-b8e6-a29cca2c8f22', '73ebff60-b698-465e-837d-0969dcc27be6', '96dd721f-3f6d-47b4-a8c3-6e9cfddcde0d',
      'b8ef7b89-c7a7-4b96-b7a9-f7efd1078712'
    ]),
    ('{foreign-exchange-risk,receivables-and-payables-management}', ARRAY[
      'd1a3bae1-0b76-403a-951c-ed76d3a97057'
    ]),
    ('{foreign-exchange-risk,risk-management-and-hedging}', ARRAY[
      'db3108a5-2046-48eb-b5f0-cb647350ade2', 'fde7fdc9-64e8-4b79-af82-290ebad5f7c2'
    ]),
    ('{fraud-and-error}', ARRAY[
      '035453c5-fd94-4583-b06b-71519099834a', '8a661223-06ca-4926-a338-b95555865a3d'
    ]),
    ('{fraud-and-error,internal-controls}', ARRAY[
      'f7937225-7151-45e7-b947-e42504ead74c'
    ]),
    ('{going-concern,accounting-principles-and-concepts}', ARRAY[
      '3ad38fb7-f859-4a31-b9e8-5c007a46de47'
    ]),
    ('{going-concern,written-representations,events-after-the-reporting-period}', ARRAY[
      'b1c0128f-5452-4d22-a9d8-c4c3db643f78'
    ]),
    ('{group-accounts-and-consolidation}', ARRAY[
      '32119637-0b7e-449d-bf11-9e4a858e9b0b', '4ab7ec48-c9bc-46c5-a520-68da5415dff0', 'a057b455-3a9b-40a4-85c9-7b289c17415a',
      'cd94a8b1-fd4e-48f0-8b5e-8130f73efa68'
    ]),
    ('{group-accounts-and-consolidation,associates-and-joint-arrangements}', ARRAY[
      '143cf440-5dcf-4f40-94f8-ff0f82e14421', 'e31c6f79-fdda-43c5-beea-7708a9011fe9'
    ]),
    ('{group-accounts-and-consolidation,business-organisation-and-structure}', ARRAY[
      'b5cc161f-cb0e-4f1d-9173-f53fb1a3579e'
    ]),
    ('{group-accounts-and-consolidation,business-valuation}', ARRAY[
      '610e3985-20ef-4495-b9ea-19aa6f626693'
    ]),
    ('{group-accounts-and-consolidation,intangible-assets}', ARRAY[
      '3c175b82-9d08-4dfb-af5a-bd4192c8c4a3'
    ]),
    ('{impairment-of-assets}', ARRAY[
      '3f9bc4f5-49f5-4055-955e-45ab544e37f7', '946f47c5-18b9-4611-9d6e-7ebfd094d3a7', 'acfb2c4b-9590-4b86-aa42-3c7c86b78fdb'
    ]),
    ('{income-tax}', ARRAY[
      '0a4bce66-8c26-4a69-9e16-9f7aacab417f', '242425c0-9024-4ce3-b9b7-be0773f291dc', '90a7235f-22a0-4317-a47b-3e17d001d333'
    ]),
    ('{income-tax,statement-of-profit-or-loss}', ARRAY[
      'c191566f-f4fe-43a9-94b8-86b93ee000c5'
    ]),
    ('{income-tax,tax-planning}', ARRAY[
      '2d52568a-f285-4996-91e6-352fb84e8edd'
    ]),
    ('{income-taxes-and-deferred-tax}', ARRAY[
      '2175ac2e-07c8-4f68-b8ec-dc62e9af4859', '3a8c35cd-9749-4de0-be8e-194ea8fc6f82', '440df439-4786-4cd8-a539-471022a25846',
      '500a127a-eb9f-4c77-bce3-76f817118ad0', '8312a060-0501-4677-b1be-50c5b27c423a', 'a1a3aec4-fe0c-4b20-b6be-c565f89d9590',
      'fc4931f9-9577-4ca8-9dd6-e7b910371883'
    ]),
    ('{income-taxes-and-deferred-tax,tax-administration-and-compliance}', ARRAY[
      '39f977bb-1615-4d14-8cb0-4e63111d6ca4'
    ]),
    ('{indirect-taxes-general}', ARRAY[
      '10159dcb-bd7b-4797-99fa-23fe65598658'
    ]),
    ('{indirect-taxes-general,value-added-tax}', ARRAY[
      '192bc4c2-6170-417a-b7e0-3982d7c16965', 'e46831ae-6f09-4312-9c7e-141946f4afbe'
    ]),
    ('{information-systems-audit-and-controls,internal-controls}', ARRAY[
      'fb745feb-3fd8-4908-a9bc-b3e878cb0c96'
    ]),
    ('{information-technology-and-cybersecurity}', ARRAY[
      '18ed889f-26d6-4c32-b96c-f47799282b6a', '6d2491b1-7862-4ef5-b7f5-2e15fa92a915', '8d1adf43-b79c-49b1-a6e7-0f38a23bb50f',
      '8ff3fb37-8782-47af-b50c-e31526190559', 'b3149288-4ed8-442f-94b1-d00f59fedf89', 'c7e0cffc-38d5-4363-a4d3-0742ce17f014'
    ]),
    ('{information-technology-and-cybersecurity,cryptocurrency-and-digital-assets}', ARRAY[
      '635bce12-4c8b-4b6f-ae19-a5dfb6d00f4d'
    ]),
    ('{information-technology-and-cybersecurity,data-analytics-and-ai-in-business}', ARRAY[
      'bb825089-78a9-498b-a60e-c9b0b3f87104'
    ]),
    ('{information-technology-and-cybersecurity,provisions-and-contingencies}', ARRAY[
      '4d0df3b1-65dd-4d28-83e6-e665bf46f8dd'
    ]),
    ('{inheritance-tax,business-law-contract}', ARRAY[
      'fc77fbbd-1249-4dcb-a666-b5ae0de43122'
    ]),
    ('{inheritance-tax,capital-gains-tax}', ARRAY[
      '3c1fd566-71a7-4834-8814-889713c6b3cf'
    ]),
    ('{inheritance-tax,tax-planning}', ARRAY[
      'dcea0664-4795-440a-965e-7b382e33b7dc'
    ]),
    ('{inheritance-tax,us-federal-individual-tax}', ARRAY[
      'c64e045d-30b4-4fb8-9f8a-b6e9660f3a09'
    ]),
    ('{insurance-and-annuities}', ARRAY[
      '13a5c0f8-8c83-4326-8eab-9b4d4cfadd41', '1cda1087-e9db-4818-89c1-b79053a77932', '1fd52df0-719d-4a64-8774-43702a41060f',
      '2f71b8ac-0f63-43b9-9692-2622d73d45f5', '54cbc909-e2b1-4b11-a06b-65f1145c2444', '7b773464-1ae0-4e58-b485-eef090b7c5bd',
      '86a61436-2306-4193-946c-6d4395268888', '9a1b5623-078f-493c-8c91-a1b93cb54d09', '9f8426a1-7559-42ec-b823-0f2f39298807',
      '9faf1150-68f6-4d06-a6bb-8169bcd6cabe', 'b9d566f8-3192-4b3f-8eb3-f82b24dfbce6', 'bf6f4b79-90b9-47ea-be62-6b29b34096a9',
      'ee706f6b-6210-4ffd-8142-c054b7b8e8a1', 'f0291eb5-684e-4caa-acf0-c161beb11ac1', 'f67c91dc-846f-406f-8fe7-c86d5c31f064'
    ]),
    ('{insurance-and-annuities,employee-benefits}', ARRAY[
      '5637b34b-5e23-4a4a-acf3-226d9434d34c'
    ]),
    ('{insurance-and-annuities,receivables-and-payables-management}', ARRAY[
      'd61c2fda-2ab3-47f8-b3c3-fdb0207359fb'
    ]),
    ('{insurance-and-annuities,us-federal-individual-tax}', ARRAY[
      'a8bda2e6-e532-43e6-8fc6-dd5ca1ab960e'
    ]),
    ('{intangible-assets}', ARRAY[
      '01ff74f7-a6d7-4f14-b3e0-6cac1c38e459', '0389985a-59be-4487-8da1-bb599b8d18d0', '1276f770-5c3e-49a6-9798-34e9921db3ca',
      '1aaac85a-e41a-4a6f-a552-47ec31c692ea', '2af73142-0aec-4c61-b911-181c694990fe', '515e07f8-ffd3-4de6-8e7f-624366ae1400',
      '5a5573f9-6bf8-4e5c-bbfb-39402f4f7d55', '920326da-6dfa-4f1f-b703-0702971730ed'
    ]),
    ('{intangible-assets,mergers-and-acquisitions}', ARRAY[
      '9048a541-a5aa-405b-ab09-cdd16c34499a'
    ]),
    ('{interest-rate-risk}', ARRAY[
      '2d66514f-8313-4790-a636-b5603ccc4b54', '372510ea-72ab-423f-a8f7-c34a12805adb', '69423cdc-1be8-4a18-9aa4-b9de4266c86d',
      'b2e1e1d0-c84a-4cd0-9c20-272762487b00'
    ]),
    ('{interest-rate-risk,monetary-and-fiscal-policy}', ARRAY[
      '3d7c69a1-e3ab-4d57-82ee-77121d125904'
    ]),
    ('{interest-rate-risk,money-and-capital-markets}', ARRAY[
      'b8bfda93-0a1d-42ac-809a-2520dd6bdff1'
    ]),
    ('{internal-audit}', ARRAY[
      '24f3f048-95f6-4117-ad42-d5e30b698a0d', '32157f39-b9f1-42ec-b4d3-0722399b3183', '68657e6a-f4f9-4302-ae97-fbf7a4f49d24',
      '7a04c094-e6df-4cb5-80b4-d6d76ef8fb26'
    ]),
    ('{internal-controls}', ARRAY[
      '4b063b78-986b-47e5-b922-0bd713e2efdb', '50b788ce-7b88-47b1-a392-9486513aa42e', '583aaebc-8534-4e0d-936d-15285d1a3f39',
      '654468b9-4aba-4d34-8433-3a77446e04ce', '73cf6332-68c5-4243-8499-a034c9f800e5', 'c33257af-530e-4921-99ae-894fbb24ce58',
      'd469abfc-7443-4143-ab05-5d44dccde253', 'd55813c3-c6a8-4aef-b06f-21a377faf3b2'
    ]),
    ('{internal-controls,audit-evidence-and-procedures}', ARRAY[
      '26c07a8c-72ac-442b-bec7-f6d91adfaf8f', '857eb91f-047d-4680-8b7c-475a539d106c'
    ]),
    ('{internal-controls,information-systems-audit-and-controls}', ARRAY[
      '7beba3b2-3de7-489e-b7a2-50664160510a'
    ]),
    ('{international-tax}', ARRAY[
      '9a13f5e1-3f45-471d-98b9-aa0c3eee468f'
    ]),
    ('{international-tax,investment-portfolios}', ARRAY[
      'e2d7b740-5faa-4288-9e1e-0d614e102949'
    ]),
    ('{international-tax,us-federal-individual-tax}', ARRAY[
      'b0592a20-d3d6-4a4e-8564-e7dd39974bb1'
    ]),
    ('{international-trade}', ARRAY[
      '0c852fdc-e945-4359-94c7-4e1afe372987', '2760558a-21aa-4d25-bc42-15a793c991d9', '2fcf2b9e-f8f9-43aa-bd6d-fe1ef451453c',
      '35a93ce0-a883-4b69-8c6f-1ad8a1e42eed', '40a5407d-d2f7-4cb2-96b9-af27d11b727e', '87f851c6-1866-40f3-95d2-2ff31c2a6533',
      '95b105cc-3656-4afb-a163-add47f295d20', 'a6964320-b2fc-470b-b37c-971052d50d34', 'c36f16a6-08e8-4d9e-8628-f23ef3ab002a',
      'd5316c9e-5553-4383-a837-ad71c9ceb4a0', 'f529f72e-0e01-4d12-91a2-b63451c085af', 'fac896f8-9738-4a4c-af9f-54541ea0796d'
    ]),
    ('{international-trade,business-environment-pestel}', ARRAY[
      '905235f6-29b0-4662-a0ee-ab58ba85fd38'
    ]),
    ('{international-trade,economic-indicators}', ARRAY[
      'c12f822b-723c-4d28-b3d7-bb93aac90dee'
    ]),
    ('{international-trade,foreign-exchange-risk}', ARRAY[
      'eb70718e-bc5e-420d-ac09-f2b6f2ec9051'
    ]),
    ('{interpretation-of-financial-statements}', ARRAY[
      '03f1b4c8-b5e9-427d-873a-6489069a8665', '26c1d88d-9f11-4249-8424-20e2f082dcc8', '276f5096-f01e-4553-ad5e-8755267afcc3',
      '27cb4fa2-eba0-4017-8c05-373a8cf7b203', '2862e7a3-ce4d-4179-a8ff-9d291ea2bff9', '2c8f7d19-386f-45b7-8248-cce4b9b8e7f5',
      '4c89c219-63a8-408c-bcf2-4979f479ffcc', '4ca86bf4-b3c1-4357-9c6a-76a51d11d2e8', '4cc598eb-4eb9-4eb3-9b06-12215ed3a3f3',
      '53a3bdef-ed47-4927-844f-052ce5b979f6', '54decd49-b9c6-4355-a809-f9e066554cf0', '55977b21-3a75-4585-9f02-d9a32a04b9eb',
      '57d32948-3d38-46d4-a9b3-624c653b39a2', '6d7689fc-5138-43ef-96db-e57d19382b9b', '75561cda-c797-4e7d-b5b6-524044778afe',
      '795c3d8d-7f1b-45b6-9c3c-abcf156ef44f', '82d2104d-77ee-4a0b-b6b3-6dba16a942c6', '885c0226-74b6-4533-87eb-b5e53abef984',
      '8dc61fdb-e29e-4c54-8817-ce63f9ffc815', '93309017-445b-4e73-99e6-8c73df87a7e7', '94cab6ec-caa3-4395-816e-5a602eb17ca5',
      '9f889c1e-464c-4a59-8408-8411d25a671b', 'a359ce40-b37b-4a2b-846a-fd51140ee010', 'a51de7ae-9c28-4e3f-8554-ce0f7c937741',
      'b0c095e9-4e5a-4c40-9a04-fa865caa915b', 'b1b2f82c-ef0f-41eb-abae-53dfd14dee38', 'd2ad96a0-0fbf-4fdd-8ee8-89c7dccafcd0',
      'd75dd4fc-f4e6-4339-8692-c674a9d2f320', 'ded345ba-b82a-4c0e-b0f4-328360b1e8fc', 'e23d96ff-b15c-4d66-9c9f-db46f79dda39',
      'e4aa5cf1-8423-47ca-b30d-fb6414da23ca', 'e81d904b-709d-4083-bfa1-5bcdb9864a17', 'f9e81292-331c-4be6-8b9d-3102bfda7b66'
    ]),
    ('{interpretation-of-financial-statements,business-valuation}', ARRAY[
      '17b77b13-eba1-4dc8-af78-ac39d31ab67e', 'b7752cf5-3cbe-45ae-8d06-7712c7ffed8f'
    ]),
    ('{interpretation-of-financial-statements,conceptual-framework}', ARRAY[
      '409c562e-9d0f-4afb-946a-bd0829b3f628'
    ]),
    ('{interpretation-of-financial-statements,fraud-and-error}', ARRAY[
      '4f7dcabd-034b-4921-83d5-d117f42cc3b6'
    ]),
    ('{interpretation-of-financial-statements,performance-measurement}', ARRAY[
      '4c2c3d69-dd98-42a5-b73d-7960d8f92061'
    ]),
    ('{interpretation-of-financial-statements,receivables-and-payables-management}', ARRAY[
      '22f372b4-f16c-48aa-a6ee-c67117dd72de'
    ]),
    ('{interpretation-of-financial-statements,statement-of-profit-or-loss}', ARRAY[
      '4a22d464-d987-464b-8a1d-861aa3679a48'
    ]),
    ('{interpretation-of-financial-statements,working-capital-management}', ARRAY[
      '5287a345-f451-405e-844c-4ae1f17d46fb', '8181c793-39ad-466f-b34e-10a4411a0245', '9534fd78-4060-433d-a626-1ab59d90304c'
    ]),
    ('{inventory}', ARRAY[
      '0424365f-96e9-44b7-b22b-ee7a188f4dd9', '086818ec-1951-4436-bf0c-718dd9b2617e', '08917a0f-0a75-4497-bfa4-394bfe2de2ab',
      '1d270981-394c-458f-aaab-0c9d87917eda', '1e1e3481-bbf9-431f-9a2e-f65c99d91597', '27d65a02-b565-40bc-9d43-68505407e5e3',
      '530a51ef-9d05-4fb6-8e2c-21429c11712e', '7416b23f-61af-4e93-87e8-b4bda7fca3c1', '7b14b209-00da-4ddf-86d4-a817e9e67537',
      '920bf8e5-2442-4c72-b9b3-906870147d04', 'b6761392-08e7-4433-8fdb-f9801ac46cec', 'db670e4c-afdc-44aa-9bf9-90c88caa98f1',
      'e04d0a93-2852-497e-97ab-b1bfe471aa9d', 'f5dca597-2acb-4b11-b30f-38838d65a289'
    ]),
    ('{inventory,inventory-control}', ARRAY[
      '901013a8-7167-4c13-bee5-f8c80264d078'
    ]),
    ('{inventory,job-batch-and-process-costing}', ARRAY[
      'cb72dd99-5d83-4ffc-9092-064aa98963ec'
    ]),
    ('{inventory,materials-and-labour-costs}', ARRAY[
      'a7935e6c-6307-4f6e-96b8-f5c492d2fb49'
    ]),
    ('{inventory-control}', ARRAY[
      '108715c1-0c9b-4f8f-bf4d-6908cf6246d7', '16fb8f8d-a8cf-4c9f-b026-e7b43c28da00', '24c12787-8f97-4dc2-8ceb-ddc4bfe106bc',
      '28915627-07ec-4913-8eb6-22460e75f73b', '2dcdbd8d-13cc-4ab1-98e6-d60e3177373a', '548ca527-4df1-492b-aa57-9b1b7e9654d1',
      '5dd83f0c-fb2c-4d47-bbb6-b6038a428f00', '67096547-8f64-44b9-9f55-72dd1872fcd1', '6d9833b0-dbeb-4808-b7e6-60bbf44ead02',
      '92d4fb1b-658d-47bc-9bd5-bfe7ef6cec09', 'a262c26f-066d-48e2-be96-9cc4ff56c027', 'b401d318-4df9-453e-8c27-67769838e735',
      'c0f2222d-0347-4ad8-84f0-1817bbb1e8a0', 'c72f75f1-629a-4539-aef5-fadbdcb6cb0e', 'd4600dc4-5ad8-44d6-bb90-ce9bb9490a4d',
      'd9793473-d139-4acb-a417-44e08b3d5973', 'dd1dc4a2-0196-49bd-8f22-97426c4fef2b', 'f0250104-ef19-413e-b903-6969524f8787'
    ]),
    ('{inventory-control,inventory}', ARRAY[
      '27545b5d-094b-44ae-b333-f40b364d51e7'
    ]),
    ('{inventory-control,materials-and-labour-costs}', ARRAY[
      '23282c82-4fc8-4753-8656-a8dbcc135098', 'cfca283f-7f71-4794-9cc1-c24f5a4e56d8'
    ]),
    ('{inventory-control,operations-and-supply-chain}', ARRAY[
      'bc849360-7967-4a01-95a1-19f7e4cfb40c', 'f2639f81-2dac-4d3a-b282-9d8de2b41891'
    ]),
    ('{inventory-control,working-capital-management}', ARRAY[
      '7874b921-4289-4351-adae-a7d195e8cc38'
    ]),
    ('{investment-appraisal-npv-and-irr}', ARRAY[
      '08f63d99-42c2-447f-8aee-b47ceac9247e', '1a968e8a-6d7d-4e61-9637-8093a5fe1cec', '1c8eb3c3-fba0-4f10-974e-5a6f927b7f3b',
      '2039fd32-6931-4ef4-bbc8-b17cbb663997', '473f3e07-be43-48d9-9874-fd28777f37fb', '53bf07aa-7065-4f61-8a7d-da3fc0e5cc4c',
      '57721f03-d161-4227-8d6d-db03cc0cb496', '5d5fdb79-908a-457f-aa90-4fcc8fe34aa7', '661bc8af-7ff6-4b66-bc02-eb5504d44fc2',
      '6f5e9629-5847-4409-9792-05f9e8235ee0', '8a1f3303-de1e-4b79-acbe-298746d89fbc', '901639d6-7218-4d09-9bc5-2b6fc20b5de8',
      'ca8a622c-2866-4cbb-9bb3-0deeb485e607', 'e90bf7fb-cb00-436a-8887-a489a6b8576c', 'edc8e92d-b4d9-4543-a1fe-89a4372e5138',
      'f5cce841-40ef-41c9-aa87-a017641a9735'
    ]),
    ('{investment-appraisal-npv-and-irr,cost-of-capital}', ARRAY[
      '2fa3d5eb-f7ee-4ac0-94cf-9a7c4b89ee5f'
    ]),
    ('{investment-appraisal-npv-and-irr,leases}', ARRAY[
      '8c9a7d16-91b8-424e-8749-bb7d9877b824'
    ]),
    ('{investment-appraisal-npv-and-irr,payback-and-arr}', ARRAY[
      '86072c4c-5bbb-4f64-bd34-eb7b232928c7'
    ]),
    ('{investment-appraisal-npv-and-irr,performance-measurement}', ARRAY[
      '5097c062-4ce6-4124-bbd6-841108540372'
    ]),
    ('{investment-appraisal-npv-and-irr,relevant-costing-and-decisions}', ARRAY[
      '01212cf0-b4e0-47ed-aa03-eadf302a7f2c'
    ]),
    ('{investment-appraisal-npv-and-irr,risk-and-uncertainty-in-decisions}', ARRAY[
      'a54fd6ba-e9e2-42cf-baf8-ed43b25ed574'
    ]),
    ('{investment-portfolios}', ARRAY[
      '000d285b-5a9c-4dcb-a99f-ee062587f42b', '048d0672-9ce9-4926-844f-1de3106fdeb9', '050d50b1-31a3-4499-ab01-2c5f01fcb19b',
      '0accb2f8-0daf-4092-8508-40d626f3bf72', '11fc74a9-0115-4a2c-ad49-5db19408c0e9', '16910f8a-c394-4e06-bdaa-a5eb6425839e',
      '1721d211-129d-4fbe-969b-87efc2c18eb0', '1cdd59ca-17fc-421e-88ee-9903a3146379', '1f2820f7-2a67-4cb3-a499-d65e37fe2839',
      '24992f9f-5e31-4d2b-8937-e57b81d0418f', '25bed452-c56e-4662-9727-b3e62cc76f1b', '2ef0cca4-e785-4423-bd67-8a3a5dcd621d',
      '33e91e73-a01d-49f3-97ae-3bfdc6b2b1ca', '34485e5f-5f3f-4ab8-a7f3-53b0620fdb25', '34edde19-813c-4717-8b90-04a4e17697b5',
      '410cf428-022a-4e00-936f-b1d88b36e168', '447fe505-a357-4134-a2d5-27f0d1f3ec02', '4eae894d-6107-49a9-bc4f-853bbf1e13a2',
      '4f95f2c1-4aab-4be0-a13e-b99aa9d1e18a', '51abd9a6-da8a-4824-ada2-1eaa0af4f3ad', '53070010-3c6c-4845-b4ac-b5883fa5afce',
      '538d979c-6746-461f-be09-e0737f8c8c0c', '539660a1-783e-48f7-af0f-9b7332ef3a99', '55856e9a-5bc2-45b0-b5ea-57ca4da1a1e9',
      '599d270a-f648-4570-a269-5e2152ce58e3', '5e6e9b65-b442-4c00-8bd2-7959ed971c26', '6620ec9a-05d6-4dbb-a648-58595085cc7c',
      '6f69a1b9-17f6-4a57-a996-40926606a27c', '71387938-839c-41b7-a498-5eb58883dac9', '724cbc00-43e7-47e0-9af2-8f668792660d',
      '745ac104-eb08-4283-a39f-567e396c3562', '760b89b2-2ed7-4db6-933e-2bcbe2e60dc4', '7924f1c3-8b8d-48e4-bc7f-dd35a0757164',
      '80e591d4-7aff-4917-93ad-2a7fb468a275', '82f584d8-a6c0-414e-bb47-c6e56e8bd21c', '95d331eb-32df-4f89-ad60-683dbbd6e3f6',
      '9ae31276-9bb7-4a4c-812d-82e51ee91817', '9c3f7c10-81c6-49ca-a826-c995132d88cc', 'a005326f-ae90-46c3-8554-6f7300469db8',
      'a62fabe1-e1b0-4da1-9bb3-35d0e942a313', 'b8c06937-2304-4ed8-9726-569958df2eb3', 'b96fe96f-173d-443c-9e61-c49cd14d140c',
      'bba84b76-0279-4ac1-a6b4-ed78dbafd660', 'bdac4fc4-6026-4269-90dc-cb77227a30dc', 'bdbea5c6-ffc4-4f76-a429-8060ef278b0f',
      'bde4ec44-d550-482a-b22f-059f1397816c', 'c760cd69-1e1a-4092-80c8-2bbc4870b50c', 'de57e76d-70a8-483a-bb41-e6decec84ccd',
      'ece00802-a66c-4a61-9ac1-2905dc9f0ce0', 'f19c042d-e1da-4430-b732-dcf4029b50b3', 'fde72f8f-0f24-4dce-84c9-aacc73cf3ae2',
      'fe0725b2-145b-4f54-814e-b383c3965126'
    ]),
    ('{investment-portfolios,cost-of-capital}', ARRAY[
      '1f098769-9c38-47d8-8990-f1ed2d4d236e', '57f73398-a12e-48b8-a294-ffd25f1463ec'
    ]),
    ('{investment-portfolios,derivatives}', ARRAY[
      'ee16df14-d682-434e-8f23-fffc558f20ce'
    ]),
    ('{investment-portfolios,dividend-policy}', ARRAY[
      '692b6676-686e-46e0-87d3-724608b91631'
    ]),
    ('{investment-portfolios,equity-markets}', ARRAY[
      '198eaa9f-77a1-4c9a-a969-3bf611b97593', '32f40340-56ed-4050-9d2d-cc9753ba7bd5', 'a87555bd-2df8-4cd1-afa4-c407dde785aa',
      'aa39cc51-d881-40bd-bb02-6df83d255ca7', 'e31c9b1d-9792-404b-89f5-c430b4fe32cb'
    ]),
    ('{investment-portfolios,financial-markets-and-institutions}', ARRAY[
      '9a0c83a6-970e-4e3a-88e2-db9204611976', '9b37b6f4-4f8e-4771-81ee-a6cce73653bf', 'c4999b47-863e-4a7b-ac93-86bee5e90b8b'
    ]),
    ('{investment-portfolios,financial-regulation}', ARRAY[
      'b10da903-6503-489a-8ce5-a2e5c50a6ad4'
    ]),
    ('{investment-portfolios,market-efficiency}', ARRAY[
      'da63af55-5c0e-45f2-8eea-f5d23b76e780'
    ]),
    ('{investment-portfolios,risk-management-enterprise}', ARRAY[
      '740dd874-39cb-4d57-8994-e69e5ae7dc99'
    ]),
    ('{investment-portfolios,sustainability-and-esg}', ARRAY[
      '3e32fc87-b94f-4e55-928e-f02253e5b046'
    ]),
    ('{irrecoverable-debts-and-allowances}', ARRAY[
      '0eee7a1a-f40e-498e-b4e5-20211bcd5c37', '191c6f1e-ce9e-4619-b772-52502b96510d', '7b17d817-00f6-4be1-a771-2d3b1d67a1a7',
      '8ddcbe1d-ccc1-46b3-948c-e200a22ffa70', '9a72bb8d-7de5-4d55-8b07-eca7927365b0', '9b48641a-cd84-45aa-bdda-d2391934ca97',
      'c9f58f66-6f77-4521-b984-80eb7595da4f', 'f5a4ca79-4ece-4469-ae48-c7256cacb0b3'
    ]),
    ('{irrecoverable-debts-and-allowances,control-accounts}', ARRAY[
      '00af7cc6-b11b-420a-a661-964614bfe800'
    ]),
    ('{irrecoverable-debts-and-allowances,depreciation}', ARRAY[
      '4d5f8c70-3b3f-4556-be06-83bcb74eea54'
    ]),
    ('{irrecoverable-debts-and-allowances,sales-and-purchase-ledgers}', ARRAY[
      '34484c45-c639-4d79-8fbf-b8b620c7aaf6', 'fe34fe4f-bbcf-431d-9df6-3cebdd926f4a'
    ]),
    ('{islamic-finance}', ARRAY[
      '17b7b3c9-a2ba-431c-967f-bf9c621f8b82', '34004bf1-a94f-43bd-abec-1790782222b0', '96f1c769-1dbc-48d7-8a6c-46c27cd6c571',
      'f1e70c71-8d94-405f-9570-79d69d84cfda'
    ]),
    ('{job-batch-and-process-costing}', ARRAY[
      '020c07bf-4332-461f-b4b8-e36f2a2dd218', '02de0d0e-260d-4d6c-895d-c4315f7700c0', '0ff74006-6d8c-4e92-87fe-adc5a8247aba',
      '13064883-6ba8-4f74-9411-d8cd6d7dc614', '1bf30ee7-93ca-4ae1-bb9f-e2786bdb31e1', '294e89ee-6dda-4819-8e52-486fbd88750c',
      '2f7a6a61-5dc1-4e41-a22b-6b25ba17c813', '37dda19c-53a7-4fd0-825f-6a378afae7ab', '3be1de60-a430-4351-97f1-51735548335e',
      '590d864f-d9dc-44ad-b530-6b52975dc223', '69e5dd46-5670-4332-90e6-7bbb0c4839ea', '6b823000-4d3f-4c88-927b-2e2047613f99',
      '6d18e176-6171-45a9-ad1d-c7edbf590238', '71ec0ec4-0b92-4616-8e3b-8ebf74c872c3', '7bf9f92e-7b56-4446-bc18-931a5549c4eb',
      '8f01ad1b-8d3d-4414-99ad-290712451083', '8f64d50a-b066-4627-a94d-0d7369f462f3', '981f649b-3bd5-461f-9fb9-43540d8a9834',
      '9870850b-306b-41ac-833a-27b7bafe3cd8', 'ac7901ef-0bc9-4492-8325-baecc9e8b41d', 'af976c72-de5d-408b-8426-671082382445',
      'b5527aa2-fa17-4f45-b17a-7a9001b8d322', 'c8f605b1-233a-4a5e-8bf3-cd66d086f0d9', 'ce2fcca8-b0ae-4178-9691-9439ddd427f4',
      'e42e0eee-4c2a-4874-887d-567f7523f00a', 'f3637286-0adf-4d36-9c3f-3c752c40ebc9', 'f7f31187-5a59-4b26-aa7a-767df1f52e80'
    ]),
    ('{job-batch-and-process-costing,overheads-and-absorption-costing}', ARRAY[
      '0a8fc59d-5d74-4e2b-971f-913878de675c', '1c144c28-5b9b-426f-b193-8b5222b6320d'
    ]),
    ('{job-batch-and-process-costing,service-costing}', ARRAY[
      '36f77aee-033a-4753-92dc-5e9b6b20a004'
    ]),
    ('{journals-and-error-correction}', ARRAY[
      '1e8bb7ba-10d8-4140-8b3f-aa16c5a4b814', '6b12ab0c-697f-4494-adca-f7048f8acc7e', 'b58adc1f-d5b5-4b75-adaa-5286735dbc64',
      'e25af897-e10b-4d8c-9ede-82c465f5b2d0'
    ]),
    ('{journals-and-error-correction,accounting-principles-and-concepts}', ARRAY[
      '1de65f51-dd0e-48e8-8dbc-471a4d4713b3'
    ]),
    ('{journals-and-error-correction,double-entry-bookkeeping}', ARRAY[
      '9156f3de-5763-4b32-bd00-e81ce031b41c'
    ]),
    ('{journals-and-error-correction,trial-balance}', ARRAY[
      '243bd3ef-93f9-45a8-8c57-02e8ba8102f5', 'de12122d-7f81-4184-bd7d-e980b3e74dc4'
    ]),
    ('{leadership-and-people-management}', ARRAY[
      '0f4e333c-4376-405d-9e58-2ce8c12c2a1b', '70363713-0c08-4958-85ec-6868c7fed0a5', '89cb6eef-18d9-421e-a10b-fcc581ee21df',
      'ba7557d6-0096-4bdf-a543-641655be4c36'
    ]),
    ('{leadership-and-people-management,materials-and-labour-costs}', ARRAY[
      'b142bb35-30cf-4094-a287-4d80b9a5fb11'
    ]),
    ('{learning-curves}', ARRAY[
      '56012aff-eaac-4daa-9e25-dc97bf9feaa2'
    ]),
    ('{leases}', ARRAY[
      '07877ec0-500f-46c3-a1fc-7f08b5e0577d', '146f8b54-cf76-401c-997a-1f11b1e42b23', '160869dc-c210-4c56-8d52-ade5d383e98a',
      '227b25aa-6770-4f91-86c8-1d0b5a66a8ab', '3148e36f-ee88-46e8-b5bd-9e6550415885', '4e4268d1-2022-40d5-9d06-3a8ebfa94a48',
      '5a0d728d-2407-4f4c-bb85-876fa9635cc2', '63ad5d47-7c8a-447c-80f8-a79469ac82fc', '8760bc9a-c6f0-4c2d-bd9c-3a38ad5211a7',
      '89ca18ca-bdf8-43a2-b2a7-d14225fa3458', '8f72fded-f0be-485d-a20a-429e676d2d50', 'c99c36db-a8d8-4822-93f2-98416f020987',
      'e49266d8-f861-412c-9b24-abb2d71b04eb'
    ]),
    ('{leases,sources-of-finance}', ARRAY[
      'ba4ece83-89a6-4cd6-b1e4-61a37657d141'
    ]),
    ('{limiting-factors-and-linear-programming}', ARRAY[
      'c838c84f-2030-4487-9b4c-9da74d1c2913'
    ]),
    ('{macroeconomics}', ARRAY[
      '01d88712-14b2-4f06-9fb2-eace935dc299', '06982ad5-e0de-4cb1-9da2-150e9ba7a3d7', '165f8e85-9996-4bc3-ad07-8ccba12e0506',
      '1f1898b8-40df-4e01-8259-2827f540f1e2', '20f266bd-0df0-4972-abe4-ece8bd44d66d', '2ba066e5-70c2-40bd-a2a1-06ea410518a1',
      '3383322b-0f6b-4559-bb61-f99f7a8aee5b', '3861ac35-3d7f-4be5-8773-7018f338b818', '39394b29-0634-4a91-b181-7e1841f414cc',
      '3e358d1d-c337-4fe6-85d2-230d26032296', '4e000d14-4e66-4f7d-a164-83051009c3ce', '5214cbcd-06d2-46aa-b7d2-1f207cd8813a',
      '5a9e931c-b59e-4ded-8d10-2cb82fbbdc20', '780075e0-ca7a-43f4-bb40-dca7cbae77e9', '7b76a299-178f-4fcc-9d31-9e17406bd759',
      '8a57c5fe-87b0-426c-a476-b6ab21c15ec5', '901387d1-c4b0-492b-8498-e3df58a6663a', '9716e7ad-1683-4a2d-8905-8fe6b6c3c6eb',
      'c65a6544-3089-49b9-bcd3-0f3159f815c3', 'de80d985-b8e8-45a3-a30b-2e80dcf6aa4a', 'deb0a0d3-3f06-45a2-b399-683f872c5dcc',
      'e7056797-2aa7-44f2-abb3-1686b79554c1'
    ]),
    ('{macroeconomics,economic-indicators}', ARRAY[
      '2c50124b-ec11-4228-a663-e0b65e90e469', '35bea61b-dedf-4c3f-bf3c-36b875be4e1b', '3d8e2eaf-f566-47f1-bc93-306ec90fab22',
      'd07f654d-8160-4317-a6ac-77c28438127b'
    ]),
    ('{macroeconomics,international-trade}', ARRAY[
      'aa27b7ef-4e10-4a96-9ecd-d4630779dcbc'
    ]),
    ('{macroeconomics,monetary-and-fiscal-policy}', ARRAY[
      '3576fb34-cf30-4174-86a2-a08e318ab7b6', '6852baa4-7507-4c34-8b1e-c736502d35c3', 'c1408452-8334-4632-9266-84fd9ee5a355'
    ]),
    ('{marginal-costing}', ARRAY[
      '2cc33b51-3f37-4b81-95e2-68f7332aba80', '4f482c27-6b60-48d3-97be-de6634ed6ec1', '73b04f60-8452-4fa0-b0cb-569fac98f097'
    ]),
    ('{marginal-costing,cost-volume-profit-analysis}', ARRAY[
      '34449e05-9731-40f7-a6c2-452f7dae5ad9', '866cdd7a-2e61-48cd-8c9b-287de3eeb665'
    ]),
    ('{marginal-costing,microeconomics}', ARRAY[
      'e5bea6a6-730d-441b-9471-973f1d937a24'
    ]),
    ('{marginal-costing,overheads-and-absorption-costing}', ARRAY[
      '63d4f1c7-a9e3-440e-a022-dfbe50e73172', '8cf0487f-19c3-45fe-9984-9c52526237f8', '9dccca9a-c133-4607-8fc6-df63efaf73a9'
    ]),
    ('{market-efficiency}', ARRAY[
      '07105164-3dd2-4e48-9811-3c8dd6751105', '2ee84a41-1e38-463d-8d4c-baa60095c70d', '495ab11a-7eca-4ddc-82b6-ac078bafbc3a',
      '7310e12c-38ba-433e-bc1c-04e5e67ae502', '975e6a12-de91-455e-8073-d56126956fb3', 'aad6a80d-c90a-4ce4-883e-1328f38d1619',
      'b43c393a-66e4-4645-8957-2ff3268e9936', 'f8dd43a0-aaff-4f74-98cb-c56c8fa10912', 'fd489fc0-c0e8-41a1-a778-92494a5feb26'
    ]),
    ('{market-efficiency,microeconomics}', ARRAY[
      'bc3e197e-306f-43e3-a967-c4758a0b7097'
    ]),
    ('{market-structures}', ARRAY[
      '6efa7669-9b62-46b7-8e6d-9715a54ce0d1', 'b8fda76d-acae-4f36-af7a-2117d6f96839', 'bb9709e2-3b6c-4d99-abca-9ea6c0d6d57c',
      'c727435e-5f25-4610-8468-75c0f2b43837', 'e1a0b87c-1027-444c-8bd8-768936b23af2'
    ]),
    ('{market-structures,competitive-strategy}', ARRAY[
      '899e900a-ce17-4fdb-abe4-a67eadd77916'
    ]),
    ('{market-structures,microeconomics}', ARRAY[
      '9fcad70d-7456-4fb8-bb50-2cf7e231c71c', 'bedb0469-09ab-4bca-ba63-99603423902e', 'e597a702-ce6b-46d2-875c-6a8c900f9baf'
    ]),
    ('{marketing}', ARRAY[
      '21a712f7-0883-4f44-824a-c143b793cc98', '4e055e71-a9d1-405f-b041-dcb60094ba62', 'c2944c36-1446-4ea9-9f1d-d64fd389395e',
      'd0f92e43-a060-42b2-9c52-badf9645af32', 'e684b167-3ccf-4e5d-9787-c380096f6103'
    ]),
    ('{marketing,competitive-strategy}', ARRAY[
      '8e413228-5216-40b4-b411-a2508d4dac05', 'f92e1fb7-6213-4c91-877e-7addaa52804d'
    ]),
    ('{marketing,pricing-decisions}', ARRAY[
      'b64a3792-421d-429b-8df4-ce4554665c83'
    ]),
    ('{materiality}', ARRAY[
      'faba6157-7206-48a8-9a58-a2d1f27243bb'
    ]),
    ('{materials-and-labour-costs}', ARRAY[
      '001afd6f-f154-41bc-a736-f659a6595120', '071df8fa-f1ce-448e-8a2e-6594cfa3f922', '0ade61f0-56c7-4e79-95a1-6be458b7c664',
      '0e51e53a-18e1-44f1-824c-df3b1790e830', '0ef042b0-7f1a-4801-9ffa-3d088c03df5d', '15aee9de-90d6-4ecb-be26-97401ca72929',
      '17577ce9-e1e2-4680-a2b1-8d2e6beefd0c', '1a791bdb-d39c-4bf2-82b1-45fb39cf0426', '24b99d9c-6ae8-4e30-a15d-e90c1bb1d893',
      '31046e71-ad40-4e82-a853-1022dcd0b366', '5a8252ec-3895-4e56-b175-9c8a749a3426', '6266db3e-cbcd-4234-8cc2-e8361f03eab9',
      '670a9fd2-f351-4654-a1f9-1383e811a13a', '7a9f2163-583f-48e8-8c3e-6701e8513112', '8e0d015f-20d3-4d9e-a067-19af4ddae3e3',
      '8fa659f1-c9d9-4274-a9e2-7bf530ab13d0', 'a4352089-7d22-40ae-ab66-e208a220bf0b', 'acc68eb3-6ea1-4602-8267-b7c66004ed72',
      'bd913b6e-23f5-4531-841f-9f9d0516d693', 'c0c52862-ea29-4e24-a43f-b010073a099d', 'd5413ac7-7b66-427e-8079-6082994e96d2'
    ]),
    ('{materials-and-labour-costs,inventory}', ARRAY[
      '2a4fb037-5f99-4adf-980d-4b9644a2e2bf', 'e82441f0-bb04-4cc1-8e37-452c2d39a46e'
    ]),
    ('{materials-and-labour-costs,inventory-control}', ARRAY[
      '1fe751d0-9078-41a9-96a2-4181012f7c1c', 'aa592954-f78d-4baf-9ea1-2c371991cbda', 'af33f525-5156-47ec-bc8a-e6486c2984b2',
      'c33e0fd0-a464-470e-a23e-d4632e87a97f', 'cd80efb7-ed85-4d1e-9e05-d53c0506b938'
    ]),
    ('{materials-and-labour-costs,leadership-and-people-management}', ARRAY[
      '1a2e9929-ba5b-47a2-a81a-311858dd33b9', 'f9895946-ec46-44fa-b0fc-335392f0642a'
    ]),
    ('{materials-and-labour-costs,operations-and-supply-chain}', ARRAY[
      'ef93a23e-b72c-4cba-8a51-3df03bcb9f4e'
    ]),
    ('{materials-and-labour-costs,performance-measurement}', ARRAY[
      'c77374c8-3bb3-4bae-9aa8-70c764190615'
    ]),
    ('{materials-and-labour-costs,variance-analysis}', ARRAY[
      '4f8395c2-69a6-4fa1-8409-f4aac9f9a82f', '646ec660-2b22-4eba-9007-4a703ebaa1aa'
    ]),
    ('{mergers-and-acquisitions}', ARRAY[
      '03913129-e0bb-4d8e-8c9e-533b9b4d7a65', '1b93c5d0-a7ff-4047-b522-dd0538bda61d', '1c93f04a-b3d4-4f3e-bd43-a1bc71706f5a',
      '3a4f0514-72dc-4ecd-8498-a7e6b3cb3764', '5e6099d1-2b15-4a1f-b563-f2b361316c84', '694ebb64-41e3-42f8-9220-988e9e588b69',
      '69efc654-54b3-46ed-b769-50a021eacf6b', '6f9345ab-18af-4e75-b52c-cd3215a9c927', '746ef304-5e67-46a1-99f9-70ccc83561b0',
      '7b8a0110-f4ef-4f9b-959c-0ef9117a0b77', '85e7e173-f38a-4bf3-a2d2-27fc1a8d063a', '90f8e143-cc95-49c5-8314-8bcff73f840c',
      'eb69d3e3-5bef-47dc-a363-fceb0238cfc0'
    ]),
    ('{microeconomics}', ARRAY[
      '005e6a64-3892-438d-a262-2d6a0934becf', '09836267-ad71-484d-b809-fbb213947731', '178c52c0-e3d2-4285-a9cd-409eb0a8fbfb',
      '1d265a2b-70a2-404d-97c8-1e0cba7f6404', '2b9e3d7d-7e41-4faa-a977-fb4436d3530e', '3af053ec-2abd-4422-84af-807abadf7fb4',
      '3bb3cca2-29cc-4406-8a3b-a384da70d6d0', '63fe0b47-1100-465b-9a5c-c11167c7df62', '66ff374c-0139-43fb-8203-3359f2b69200',
      '8159da7c-f120-4a90-af97-3b89aa16a177', '835ccde2-fac5-44d6-b0fd-a6489929573e', '84b81ee9-a7f8-4203-bfe7-2aa6be4c55d2',
      '992cbee2-e4ca-4a87-9275-ec5c52422a23', '9c3deb7c-0e0e-4472-b29a-cb6411783471', '9fc63866-29b6-4cbb-8e75-2878ae9eda67',
      'a852f436-090a-4d0f-88e9-76d427353c02', 'aeb8eee9-0098-4b2a-8fd9-2518cfb5b228', 'b9ab5f75-24e4-48c4-8e87-0f131cec0745',
      'c1c0a97d-2fbd-459c-8373-c270177f9c99', 'c2006505-30e4-4bcc-bb75-7452d85c88b5', 'c5e15411-8891-45fd-b8fe-90bbbed15e99',
      'c90a8457-1103-4eaa-ad9d-c988560a008c'
    ]),
    ('{microeconomics,monetary-and-fiscal-policy}', ARRAY[
      '1cb387c5-038a-457f-b7fc-beba3788e893', 'afa005ee-09d4-42bd-ab12-17f160382ae1'
    ]),
    ('{microeconomics,pricing-decisions}', ARRAY[
      '9dd4911b-62a6-48e6-819e-8b2a44fd5642', 'd440e7bf-c5df-44f3-957f-0a27c59dd025'
    ]),
    ('{microeconomics,relevant-costing-and-decisions}', ARRAY[
      'a4e4dd53-ada9-4d6e-8010-fc1cdc736bc9'
    ]),
    ('{microeconomics,sustainability-and-esg}', ARRAY[
      'e086d59d-2749-48fc-a78f-5c52469c6be4'
    ]),
    ('{modern-costing-techniques-target-life-cycle-throughput}', ARRAY[
      '1b2ed7ad-679a-423d-996d-2628a3852bea', '2632e3ea-b18c-45f0-a4b2-e68be2525e49', '2bfb275f-69c0-4c28-94d8-98d7a1ee5db7',
      '2ff05b63-9b25-43f7-96ed-6a7ef4b9486b', '45cf5f4d-545a-4de7-a665-8619d27778f5', '870b366c-691f-4846-97ab-0e06ba7d057c',
      '893897ac-8ba9-4110-8977-1eec6ebae413', '981f7e5a-0de7-4f94-be07-b7e811552562', 'e2a90e13-2967-4bef-bafb-4b1fcc18624c',
      'f11bb0ed-b26f-4470-a0f2-85eb8ac9fd51'
    ]),
    ('{modern-costing-techniques-target-life-cycle-throughput,budgeting}', ARRAY[
      'ca44ad8f-1b19-486c-8c02-fbc73dda1f1a'
    ]),
    ('{modern-costing-techniques-target-life-cycle-throughput,operations-and-supply-chain}', ARRAY[
      'baed3f09-0a7f-4e03-92f4-34cedfaa7898'
    ]),
    ('{monetary-and-fiscal-policy}', ARRAY[
      '11f43872-4055-4c68-969e-81c7135678bb', '23d4634d-5838-4e89-a453-31bd6f2902f9', '3f34814b-d3c6-4bf5-a354-f871e3d3a094',
      '49aac460-2eca-4999-8313-3adc729fe0b0', '5f60845d-fe9b-4050-ba46-323a99c6826c', '620b2d27-3eaa-40c7-a9d5-a86954ce0436',
      '663f37db-b599-443e-88d5-aaca53031d83', '7374a9e0-289c-4830-a2c3-f937f0723c9a', '8e4282a5-e78d-41c1-b9df-95a7d0ab0080',
      '978e3ab1-e9f2-4236-8c89-286c91875d31', 'b693409f-6516-4637-9060-a82fd6203406', 'c3e6bbda-d067-47f3-9c80-d7cc1befe7dd',
      'dc017b3b-56db-46c7-bc36-4daab5671c98', 'e59de67c-c200-469e-83c4-ea901beb42ec', 'eb87c549-f511-4654-a064-0c5f84b22295',
      'eeb0f28d-31c2-4a71-945b-b33f350e050d', 'fac4eabb-8896-4b06-866b-21be53b89c35'
    ]),
    ('{monetary-and-fiscal-policy,budgeting}', ARRAY[
      '2c5ac997-0a1e-447c-a70a-eeadcb709909'
    ]),
    ('{monetary-and-fiscal-policy,financial-markets-and-institutions}', ARRAY[
      '662c2494-b698-4d01-a21d-a1926495c1e4', '9733c0e6-3f47-4420-8022-0225e0616a88'
    ]),
    ('{monetary-and-fiscal-policy,interest-rate-risk}', ARRAY[
      '4b537f81-5ccb-4ba4-ba98-e5dd9d431b5d', '812af908-9abb-41f5-90f6-3a61b1ddbcd0', 'dfcb0ac1-923a-48c8-a333-e2935d7c1fcd'
    ]),
    ('{monetary-and-fiscal-policy,macroeconomics}', ARRAY[
      '7437774b-62ec-41d7-a398-6a36474bf346', '7fd2e5c9-2a0d-415a-992c-3c9baee35751'
    ]),
    ('{money-and-capital-markets}', ARRAY[
      '0cd55fb1-c3cf-4961-8234-b24fc3d2e0f0', '10e32501-ef2b-4247-a63f-e4c308f58c7d', '11bcd24d-4b07-4371-b746-0490a47358c4',
      '14aea7eb-3d90-4fad-8965-cc85a0c0dea0', '2947c35a-83b9-4ff4-9e74-e73d723d8a98', '540b4a46-bce1-457a-b555-08c7725a2eec',
      '6b7e7ced-1988-4e91-bce0-ec3d16fedfc0', '735f177d-1e62-47f7-9fec-9164a763fc8b', '81b76cfe-f921-495a-80ce-333f5fbfe799',
      '882f126b-7b4d-4b0b-a845-5b072d72ed39', '903bde16-54e7-4810-aa1c-343121244ed5', '96f75cad-2200-4550-b59b-42e046afc339',
      '9b683ba2-c9e1-455f-8d95-62b171c3e504', 'aa6baf2d-f46d-4612-85a0-5f146ba1e662', 'd48f4aff-d188-4599-8880-44e4c02b6f49',
      'f93b48a2-3f9e-4f61-af25-53a4c16fb112', 'ffa96cb5-6037-497e-b78e-d233d2940dd9'
    ]),
    ('{money-and-capital-markets,financial-markets-and-institutions}', ARRAY[
      'e58f24e4-1906-42e7-a4c9-84415ddbb3d7'
    ]),
    ('{money-and-capital-markets,interest-rate-risk}', ARRAY[
      '178ba4d2-9e3b-448a-991b-eeb7cd2473b8'
    ]),
    ('{money-and-capital-markets,sources-of-finance}', ARRAY[
      '16cd29f2-4db5-4cf4-b564-d30e41775e7b', '9fa4907f-71e7-4f0b-b545-266279de8228'
    ]),
    ('{national-insurance}', ARRAY[
      '101cda8c-0857-4ee7-baf9-d3ce1f9fe1eb'
    ]),
    ('{not-for-profit-accounting}', ARRAY[
      '04395ffd-9b1c-44a2-a33c-e785992cd8f5', '1fa0d0b2-7157-4f13-aaf8-87e24df75441'
    ]),
    ('{operations-and-supply-chain}', ARRAY[
      '07aa0343-725a-4b03-aaae-e7ff263b04b8', '0c0f72b0-d439-47ec-bb1c-28646d3a4932', '10efa1b7-22d7-4e77-b0fe-c939bdd8b78a',
      '1d996b96-9f9a-4899-b9ae-6d855fec786a', '1f48df61-d6bf-4a9d-b671-6b6ac6c7c51d', '22e09d3e-4e99-474e-84a2-e9f084e82e22',
      '25b21269-67d6-480a-9926-3449609e1e71', '54cc65ef-a0a1-44a4-b4cd-57d766f9b8e8', '6e4f1f20-f867-4f33-88e2-1111831353fd',
      '71e0eb90-911a-42e2-accc-c2dc5792675a', '74f38ef9-d052-4e5f-9b44-9db68ec80551', '83957beb-3967-4d2d-9408-91ef406a5bd4',
      '87a2ebb7-fcb9-435a-8994-7f22c26b70a3', '90739028-0d71-40ce-83d6-efe7838aaf59', '9a0eb816-7996-4d10-85de-c6d798607a6e',
      'd347b992-3f51-45d0-b564-8e47ac5f28b3'
    ]),
    ('{operations-and-supply-chain,activity-based-costing}', ARRAY[
      'c735f67e-ece2-4770-8ad8-5f67efb0161f'
    ]),
    ('{operations-and-supply-chain,business-law-contract}', ARRAY[
      'b72a9e96-eb9b-4fe0-a113-8656c2232da0'
    ]),
    ('{operations-and-supply-chain,inventory-control}', ARRAY[
      '49fe8bc6-629e-41e1-aa6f-8f0ddb6bf2a6'
    ]),
    ('{operations-and-supply-chain,modern-costing-techniques-target-life-cycle-throughput}', ARRAY[
      '405f61a5-0ffe-492f-95c3-f271d2fbca2b', '63b56758-2d43-49ac-aea2-41419c9c6c5c', 'e452bd63-8e64-4573-87cd-db8cce3a944a'
    ]),
    ('{operations-and-supply-chain,performance-measurement}', ARRAY[
      'e8be6b78-b022-4527-99de-26f9a047298e'
    ]),
    ('{other-assurance-engagements}', ARRAY[
      '1f65a9c8-1c58-4ee7-b661-5b8cc6719978', '2b04b3dc-34af-4c61-8f1d-cdb741b3aeef', '2e258ea3-c467-471f-a26b-52624559064b'
    ]),
    ('{overheads-and-absorption-costing}', ARRAY[
      '0348365d-8485-4fb0-8397-9bf28b124756', '05341de3-4c40-49ba-bed4-9ccd81fc8237', '1a8aad66-c907-4679-b60d-1f4c75629aa1',
      '392b10dc-b74b-4958-807c-1c16ef9d00b0', '42e13316-9cb1-4c9c-ba16-a2daa79cf01f', '451b2095-dab2-440c-b550-f54c9cc93fa9',
      '567a0a5e-8ce3-4261-b6f6-e4a9260f0001', '5fd138a1-b65a-4978-8b47-90f3e4289056', '6ccf5cbe-7b65-4690-b021-fafd29eaa640',
      '7accaf7f-c4e6-45e6-830c-9a2f00c479a1', '87887794-3e8a-4933-8f12-bf407e034059', '8b9d2ed4-8df2-4036-8514-8442811233d9',
      '8ebe6a82-ce85-4b1d-9cd1-b7963ccf2240', 'a5b002d1-75d6-4789-a8c1-cc42212a49fb', 'b0319756-1ceb-434b-9a7f-54579902e6e2',
      'ba51c9a2-4a4b-4baf-b22c-abad0d7ce65b', 'd3ffaa82-680c-4fad-8e7a-e8a4a7f3a062', 'deed2e0d-15f3-44aa-af85-5667be1075fb',
      'f0eb988a-144f-488b-845f-3631bf6c43d6', 'f8e0adca-c94a-458e-bc29-5820b35fbc02', 'fca969cb-d073-4f0d-b8d4-23a4a50272bf',
      'fe57f656-8daf-4447-b915-00f136556aa9'
    ]),
    ('{overheads-and-absorption-costing,activity-based-costing}', ARRAY[
      '49e9a744-3f74-4dba-9ab6-71ab3a580b73'
    ]),
    ('{overheads-and-absorption-costing,cost-classification-and-behaviour}', ARRAY[
      '5a71b97e-7a13-43e8-9851-74d1a5569d71', '750e72b6-28df-4381-8036-ae3d5c14a509', 'bcf2a7af-b867-48e9-a931-a8198ab74bc8'
    ]),
    ('{payback-and-arr}', ARRAY[
      '43f1458e-7b67-4fa4-ae7e-f93223be0037', '83788ee3-d353-4969-a05b-53a16c31aeaa', 'd9e2756d-f52a-4360-baef-c9e0d96f29af'
    ]),
    ('{performance-measurement}', ARRAY[
      '05508554-a759-4c03-9530-4d5c5fc6b318', '2853711e-4f05-4cc6-abd9-51d41cf0bdf2', '2f1d2f67-c133-4808-b1d6-f5d3349991e0',
      '459ed46f-33a6-45cf-82a0-974a0eb0d9e7', '516d0dc1-9d63-4f33-97cd-e62065c24168', '63f1266f-e247-4c35-a22b-d56f266e54b2',
      '7a9e4e03-4548-4091-a3c0-9743af21968d', '89becf86-9693-4b15-8b76-ffa9a4ed4119', '8e73b231-b2d9-4059-a672-f4a58aa3855b',
      '90b82348-112b-42d7-8a44-82062dbfc8a6', '9bca336e-1240-4156-8b6f-45b757109611', 'a482ac29-4810-4cd7-94f4-364ea68a5fa6',
      'be460ccd-51ab-4990-afb5-8bb1213c6eab', 'd627f0c8-ed60-486a-a342-1b6ed037ec44', 'ec8d86c1-ac9d-4602-9445-fca5bcb48922'
    ]),
    ('{performance-measurement,balanced-scorecard-and-non-financial-measures}', ARRAY[
      'b62a265f-4513-4129-8f1b-1baaea998489', 'edb6a9be-0819-459e-a979-1d75c8e6f982'
    ]),
    ('{performance-measurement,business-valuation}', ARRAY[
      'a545f2ab-eff9-475a-803d-bf233afd173c'
    ]),
    ('{performance-measurement,data-analytics-for-management-accounting}', ARRAY[
      '53fa5b93-80f6-486a-b2d8-075494846c53'
    ]),
    ('{performance-measurement,divisional-performance-and-transfer-pricing}', ARRAY[
      '2749bc8b-a93d-45d8-bcb8-53b156000704'
    ]),
    ('{performance-measurement,leadership-and-people-management}', ARRAY[
      'a9895624-9a71-4688-a78a-b358f0d3de41'
    ]),
    ('{performance-measurement,marketing}', ARRAY[
      'cf1335db-92f4-4205-8569-55d551bd3eb5'
    ]),
    ('{performance-measurement,variance-analysis}', ARRAY[
      '4882bb21-1896-457d-9f7d-6dac9b7f8cdc', '5344509c-d96c-4ced-8c27-ffba852baa33'
    ]),
    ('{personal-finance}', ARRAY[
      '08061c4a-a3b6-4c9a-aa15-1cf99568abd3', '093fa0d3-9064-456b-b535-c268f22f576d', '1c0a7771-7c9e-4c58-82d7-ee39f3922ec5',
      '1cc25970-2d00-4320-aefc-018703200e5b', '2800300e-0500-4c61-9da6-5c14c87020d7', '39bae156-b5fd-4e98-b015-09c2c7b9adb5',
      '4d01df19-0ef3-4823-933a-b45ec9e0a4c8', '56f40a8e-2461-46e8-a8eb-121899462aa1', '5a55e34e-9c49-4850-84a5-1b6b7fe6cff1',
      '5cc95593-3722-4a9d-9ae6-7750151142b5', '5d627460-94a2-4a87-b621-6e937215ba96', '70039dac-4b69-48cb-b043-29b6e560d00f',
      '72a5172d-4dc2-4934-9c69-2a9af9b12280', '78f3e387-6f61-41a6-b715-0d9a59d24f27', '79efaf89-49ee-4b41-96e4-4c2cbdceaa44',
      '7dfacc9c-79ce-46bc-a7db-c7bbf271cdbb', '81492297-9992-4b84-acfc-b35b9ceb578b', '8f921aa5-670f-4b5d-9f01-645e7ca49094',
      '95ef0645-e535-4aef-8e2a-92627845454e', '96bea763-0965-44fc-ad61-fc3cdbbeb990', '99903950-be2e-4287-9de9-f9a70c9c0d35',
      '9993a371-4d8c-4245-8383-fdcd07957375', '9fdf0106-5762-4398-a805-f005f6c5bdfa', 'a29dddcc-110e-4933-8e5f-8474e9f7efd3',
      'a2ae9197-3b27-43e8-85d1-18205458fcfc', 'b71fad45-45e3-4fbd-99ec-f91088d473a4', 'ba33c904-6384-4c32-92a0-e131545b0606',
      'c501160e-279c-488f-98f0-0af075049274', 'e3ced1f3-74eb-42b7-bd95-2afdef1770ef', 'f1ea6619-7cd6-489e-870b-e07a2e62ea52',
      'f976e0f5-6584-4bc7-a124-a798850db24e', 'fd653ebb-e3b7-4ebe-96f5-0fe46c16b60a'
    ]),
    ('{pricing-decisions}', ARRAY[
      '1047c8c7-e355-4b33-a8fa-723913ccb80d', '17623878-fb0a-40c8-bd33-2380e7fccaa0', '1f424b31-bb3e-469c-8235-bc517c5234a6',
      '34c47df0-4001-475f-ab1a-b3f196fce393', '4341ce07-357f-462d-b237-403caae4abc7', '523fccc3-8ab9-42dd-9132-6c5abede50a7',
      '5a29073f-ec9a-43e9-bf0b-749887f130e7', '7899ac2a-53f2-4367-b1fa-216a61ad6ab9', '8bb7a833-ce2b-4b4c-99d4-31306d0ccd3a',
      'b3b4582b-2d82-44f4-b488-fc4404ebe22a', 'c1474a66-8a74-4e24-b137-151e13f135ef', 'dd88195f-f273-404c-8a4e-727a1a913206',
      'eed5af77-6165-4861-81ca-60477b5b100d'
    ]),
    ('{pricing-decisions,job-batch-and-process-costing}', ARRAY[
      '2552bb80-aefb-4431-b4cd-b6d2f8a0b0fa'
    ]),
    ('{pricing-decisions,market-structures}', ARRAY[
      '569af1af-bb8e-4283-b452-56c221476c15'
    ]),
    ('{pricing-decisions,marketing}', ARRAY[
      '1e63c21f-be4f-4121-9392-afc1fbbed863', '20fa5c39-38b2-40d0-ac23-06ec2428cd97', '3b7e7689-72a9-4807-a0da-6e2046fb0f57',
      '4598d1c2-076e-437c-9c81-60d40966b135'
    ]),
    ('{pricing-decisions,modern-costing-techniques-target-life-cycle-throughput}', ARRAY[
      'c46c4b3c-4419-4dd5-ac80-fabc296e3601'
    ]),
    ('{professional-ethics-in-audit}', ARRAY[
      '2d276304-1791-4820-a88f-fcaa1c9ca6c3', '8cfd08c6-1d1e-403f-97a2-655045d39c73'
    ]),
    ('{professional-ethics-in-audit,business-ethics}', ARRAY[
      '9caa4eab-2cc6-4a88-8f2b-66942e6d9334'
    ]),
    ('{professional-ethics-in-audit,conceptual-framework}', ARRAY[
      '1402d260-cd68-4889-a973-673ab1e33c1a'
    ]),
    ('{project-management}', ARRAY[
      'cfdde390-1b8a-4966-8388-46b72f610c4b'
    ]),
    ('{project-management,investment-appraisal-npv-and-irr}', ARRAY[
      'd709e635-0b6d-40bf-b84c-e3a654bd0486', 'f016ab1a-afbf-4038-86ee-eefce3c7a389'
    ]),
    ('{project-management,operations-and-supply-chain}', ARRAY[
      '8b6bfb67-a9fb-4df8-9624-08a3588f7fab'
    ]),
    ('{property-plant-and-equipment}', ARRAY[
      '0472b2d6-2be1-45a7-aad3-bd10faba28fe', '15f21788-74e9-4bbd-963b-bade6615100d', '2e365c53-51b3-4328-bce3-a107742a3771',
      '31e46098-cc76-4b09-8880-20fd572c22d9', '34919373-b77a-4a9f-88ae-3caaedadcfcb', '39a9cabe-eee4-426d-82c0-63c79fc6d438',
      '3ce7aa07-3f9f-4adb-af2a-6b7ddb5d63ed', '51bd6930-8dea-4b53-ae15-58a23b721e7a', '774035b2-f832-4642-9932-4323819ec5cf',
      '7a6f5eec-7247-495d-a6db-266a900b7220', '7dfacc04-cfcb-4570-b042-17d650c0b5c0', '8d31b05d-93e2-4aa3-9f47-7e5014397b80',
      '9f05ceb8-a703-4521-ac69-42b3ef3df813', 'a52be9f6-db81-41dd-82db-5dbc313331f4', 'a5864591-56f6-4089-8e3e-d5a79f4632e7',
      'a6d4c495-aa1c-4728-9ae1-e52a0dc747ad', 'b9b26e93-89f2-4065-b4ac-e49f6b7d2778', 'd6d5633c-456e-4052-8ba6-f8e87e338eea',
      'df795aaa-756c-4933-b78f-65e74520acc3', 'e6a88226-bc8b-4980-9bab-96cd9bcdf099', 'ee8b80da-efd4-456f-acc1-d5d6ac82c36b',
      'f19da358-3547-4955-9550-834624ae0836', 'f733a52c-9a75-44f8-ac58-7c09fef5f43b'
    ]),
    ('{property-plant-and-equipment,capital-gains-tax}', ARRAY[
      '8298d21f-2c6d-4bbe-91f7-b9f51d50566e'
    ]),
    ('{property-plant-and-equipment,depreciation}', ARRAY[
      '870451dc-4bee-427a-96ed-dbee1a5533e1', 'a6567940-b440-429c-aadb-17c861f083ce', 'cd11c9b5-0fa4-449c-8774-88dcde536308',
      'f357525d-e959-47a3-92b9-714498fc0417'
    ]),
    ('{property-plant-and-equipment,internal-controls}', ARRAY[
      '0f060d80-3937-441d-81ec-36373f0c6e13', '58679193-5b34-4212-aeb1-08940349f9f9'
    ]),
    ('{property-plant-and-equipment,statement-of-financial-position}', ARRAY[
      'f038adf6-d1b7-4a8b-8382-8ff2a09779de'
    ]),
    ('{provisions-and-contingencies}', ARRAY[
      '0a6c4e4d-cbba-4b07-abdf-e3cec26cd9d8', '1595bd01-f466-4bdd-93f6-18834d9a7c72', '32be6971-b374-4eb8-a4f6-284735a8d60a',
      '3503c0e8-5ef7-45e0-ae58-8a2e51715e4a', '600e26ed-8d85-4fed-ae22-5cd497c8dc2f', '6fda3a05-bd0d-405c-8bf1-bf61596388ba',
      '76200198-4c91-458f-bae8-169a3b9a1852', '7c5d529b-e96f-4dc3-84ca-2478620f1f29', '8478ea5e-c07a-40b6-8416-510f82ef2d02',
      '92474837-6b00-4be3-a6a5-07bfea1b0fba', 'ba95dbfa-8fe3-42e1-bfa2-836552689df5', 'bd2357c4-2a52-49b4-89bd-0a041fbe100d',
      'cb78e09b-7a01-4a61-ab90-0ecd2ec5cf2f', 'dfbf65ec-38dc-450a-9e1f-b124ed9bbcad', 'e74ffecc-170c-440c-9070-b3244f30b8dc'
    ]),
    ('{provisions-and-contingencies,environmental-management-accounting}', ARRAY[
      'fb335bcc-b459-4d9c-a171-d2e43474d5a4'
    ]),
    ('{ratio-analysis-for-finance-decisions}', ARRAY[
      '02a32304-f7b7-4815-afd7-60b23e8ad518', '06de8ac6-07e9-4290-9589-87ccc03bbcd2', '5eab9f86-a558-42fc-921e-51f2183f0964',
      '7163eeb3-d041-4f69-b557-9b4ed053faa7'
    ]),
    ('{ratio-analysis-for-finance-decisions,capital-structure}', ARRAY[
      '82ee5376-866e-453e-a777-d023bd7c711a', 'cbcd0c04-7010-4a3c-a185-75b0a6f0d37b', 'd24e1fc1-a8d3-46a2-96eb-c6fc28fd5921'
    ]),
    ('{ratio-analysis-for-finance-decisions,interpretation-of-financial-statements}', ARRAY[
      '32e09174-7cb7-4717-b874-324299a474d8'
    ]),
    ('{receivables-and-payables-management}', ARRAY[
      '18462449-34b4-4d38-a8a4-a8b6e526572e', '1f297d83-f292-4915-a6f8-c24a4384ef73', '242911d9-187b-40d2-9527-c00b34e02027',
      '2cac5ae3-032e-419d-887e-162faa00a0e3', '2dec68d0-45d7-455d-9381-838956e1acdb', '3202fe0c-7d53-4ad6-8aae-e18ae962b233',
      '49b02bb5-6f91-4bb7-90a6-fef72bc7f392', '50e23e90-8df7-4487-bdab-2a77df8e1841', '52b1fcb4-0f1b-4841-a715-a33505e8166c',
      '6329cefe-787b-4b98-9772-747151c12e47', '69418d2e-6716-422a-8930-d3f4b4115c97', '694f3420-676e-41f9-9ba1-d1f56d28139c',
      '6b237de6-d6fc-4795-82b2-8e1e70959cb7', '79891e0e-4c80-4576-a377-72ec77dcb26e', '83d15237-3257-48b7-9b4f-b539574f8235',
      '86c71661-86b3-457f-8886-88a0db299583', '87f15cde-4038-44a7-a5e9-f0bafb210db0', '92b06a9e-f0ed-48f3-b005-fe74510b4596',
      'c1cbbc89-67ec-4ad6-8f29-0cbd454ff649', 'd00f5c5f-69a5-4b8c-9b05-320521eca678', 'ec5df902-6cee-4e7c-a34b-b30c2d42c1c1',
      'f2637552-4a97-43b9-9d4e-0dace9d83020', 'f5d1fbf6-6b64-4e19-96d5-09839a248b69', 'fe234ba1-3fa2-4a3f-9eff-4e60fa72f3e9'
    ]),
    ('{receivables-and-payables-management,international-trade}', ARRAY[
      '2e9470d2-60a0-4646-acab-ac7289cdad84', 'fa41d16f-2088-49e7-a41e-66ea06ce8bca'
    ]),
    ('{receivables-and-payables-management,interpretation-of-financial-statements}', ARRAY[
      '6e9d7f8a-4cb2-4934-af53-ec6f20a2cd3f'
    ]),
    ('{receivables-and-payables-management,sources-of-finance}', ARRAY[
      '6b372abf-34c2-4b36-aaae-6ea6d4735fe7', 'bdc2c05b-fa95-49f1-9f83-8430ebfad7b5', 'd33e2d8d-5ace-4223-8dfd-9383dad0f562',
      'dc009e22-9c85-4c57-9d5b-29453d674da3', 'e91f3f7b-d971-4381-875c-135980c88d69', 'ef5bccea-63a3-4d5a-9d01-a35a5064dc09'
    ]),
    ('{receivables-and-payables-management,working-capital-management}', ARRAY[
      'dddc94f8-a758-4e9a-895a-90d7f718e5a8'
    ]),
    ('{relevant-costing-and-decisions}', ARRAY[
      '1b00987e-dacb-4d61-9c2d-c23b90bc15da', '205bb9bc-d703-49f9-b34f-11cf42721e71', '22c2f717-57fc-4056-91f2-480187555d7b',
      '45df5bdf-25af-4d17-b1ab-f1196d5796a1', '4a1616cb-8bea-42df-996f-faf9bd38c875', '5de463c3-b11a-410a-a77a-90c38be3da8e',
      'a2707054-757e-45b8-9a11-08005f935c69', 'b45143a6-6ef7-4f7b-87cc-260108dddb95', 'd8975df2-bfaa-4015-8163-c30a67d12ab8'
    ]),
    ('{relevant-costing-and-decisions,investment-appraisal-npv-and-irr,cash-management}', ARRAY[
      '02e33799-d65f-4e8f-9c75-ede2a2ba34d7'
    ]),
    ('{relevant-costing-and-decisions,microeconomics}', ARRAY[
      '65f55d5b-da86-426e-bcf1-8f7906414f53'
    ]),
    ('{revenue-from-contracts}', ARRAY[
      '1e6ed41e-5184-4f51-843d-1afa3da7be41', '2aed9b06-1cd6-4303-b184-65861f317d29', '3a58e432-ca6c-4df7-af59-7ebb9aa5e887',
      '3f9ae648-b9e4-4893-b847-0b76c668c14a', '4da08853-b6a0-4640-9e3e-08b275e5b624', '7830b424-5b45-4ef3-ba1b-dff698885728',
      '7e93b419-e1ad-4fc9-9387-1fcc37788d2d', '8f5663db-b943-42b9-a382-06d314d484b0', '93dcf35d-2069-4095-85a0-9bc4ce02bbaa',
      'b62528b1-b119-4522-ac9b-47c9c7a68b32', 'bbc29d74-0bf1-48a8-9692-f676c45b4795'
    ]),
    ('{revenue-from-contracts,accounting-principles-and-concepts}', ARRAY[
      '242c721c-742d-4213-80bb-364d2b495a39'
    ]),
    ('{revenue-from-contracts,books-of-prime-entry}', ARRAY[
      '431c35a9-b4f5-478f-a8d5-5728f751e298'
    ]),
    ('{revenue-from-contracts,statement-of-profit-or-loss}', ARRAY[
      '7f77e0ac-99d4-44cf-8b1d-2a80ec44f1c4'
    ]),
    ('{risk-and-uncertainty-in-decisions}', ARRAY[
      '238f87c6-c9e7-4e04-963c-8bda3d4c02e6', '593cfd08-4e73-48a4-ac21-9d40fde3d449', '6fe71b0d-8857-409c-b47f-d60ea994fffe',
      '83560fc9-f20d-4794-8ce8-f058f3ccd107', 'd123ee82-147c-44d2-b1a8-9f2d85bc26af', 'e1641f34-29a8-4509-b47e-31b9ed9e3a36',
      'e7f3ae0d-5c68-4c7d-8971-c13d233cc6a4', 'ea803e22-67d7-48a6-8c34-cb69bad3a686'
    ]),
    ('{risk-and-uncertainty-in-decisions,data-analytics-and-ai-in-business}', ARRAY[
      'f68cad5c-56f1-4d82-8749-da17ca2cca8a'
    ]),
    ('{risk-and-uncertainty-in-decisions,data-analytics-for-management-accounting}', ARRAY[
      'bfb133f2-8136-4ef0-93fa-989cfd7a6892'
    ]),
    ('{risk-and-uncertainty-in-decisions,investment-appraisal-npv-and-irr}', ARRAY[
      '3d382068-e41f-4371-811a-ed141dac3c7b', 'c6491a7a-1068-4394-8949-2f07689ccb01'
    ]),
    ('{risk-and-uncertainty-in-decisions,strategy-and-strategic-analysis}', ARRAY[
      '4628904c-7598-4b39-8f2a-f58bb5cd15ff', '8f683518-84c2-42d7-85af-08aab09babee'
    ]),
    ('{risk-management-and-hedging}', ARRAY[
      '878c956c-7460-4518-9d3b-43518e3739ab', 'a60aad23-002d-4914-833f-8a24b3da484d', 'ac5f1b25-dc8a-44c5-a5b9-3d19718b469b',
      'fb011230-e163-4e5e-bbb3-26fbb35411b8'
    ]),
    ('{risk-management-and-hedging,derivatives}', ARRAY[
      '42e3b47a-dd6b-410e-a901-8f72b393fb51', '4d142c74-496f-438e-94a4-8b313f062a77', '523d2adc-adf2-48a3-b864-41d8baf8a189',
      'abffa98c-b246-41f0-8bb5-21eb1d2f4509'
    ]),
    ('{risk-management-enterprise}', ARRAY[
      '095d3377-0f76-420b-b278-c351fa47e16e', '140fcbcc-7c39-4a54-9cc6-f3959c8484b7', '2e618638-a72c-47ef-a018-3635706dc4a0'
    ]),
    ('{risk-management-enterprise,financial-regulation}', ARRAY[
      'd0284cfa-95df-41d6-97c6-9e09a416988c'
    ]),
    ('{sales-and-purchase-ledgers}', ARRAY[
      '05ea8027-58dd-4ad1-9ec8-f61800a9c411', '08447b43-ce8f-4790-91b1-c50575498a8e', '3b0206b3-7e35-4859-90eb-2d7bc51ec837',
      '520fc594-18b9-4709-97e2-02e6787e6f30', '537d4f6d-27d8-4f6f-8fe7-6a17b2be60a3', '5a6acf1a-3d16-4642-920d-e103162c2341',
      '66ffdafb-b3e8-4ba9-8deb-244df7d2f5e8', '6c1e48e3-788a-4d62-b19b-ca5f932ae4fa', '6ef3a64a-0a74-468c-970c-d7a345f9fb13',
      '8f69bfb7-1e65-4c9d-8e25-17b3435b3632', '9a868a04-c1ae-4012-920e-17f1c9aab788', 'a0c7064e-af96-4b25-beb1-c5b276e8cc92',
      'a53a9c9c-bf14-41fe-a345-8f5d0da5a23e', 'ac683cee-67a0-47ae-8f61-727cab08e07e', 'b0312a46-4346-427f-8fd4-bb27f0e1cb18',
      'b2f000ef-0ec3-4b2b-a9e7-a8608654e292', 'f5b1f0d5-2920-441d-89cd-ac95ff774d1d'
    ]),
    ('{sales-and-purchase-ledgers,books-of-prime-entry}', ARRAY[
      'fe92964b-a4c7-4b9f-bab4-1d1c8538d116'
    ]),
    ('{sales-and-purchase-ledgers,control-accounts}', ARRAY[
      '2b48113c-bdd8-4361-85e9-7ed999d11a1c', 'c01d937c-0f4e-4e78-b631-ae4fa5ca0fd2', 'ef5378d4-41a4-41d8-bbba-106b0851cce3'
    ]),
    ('{sales-and-purchase-ledgers,information-technology-and-cybersecurity}', ARRAY[
      'f81aa105-79db-476e-a750-a50f564726a6'
    ]),
    ('{sales-and-purchase-ledgers,internal-controls}', ARRAY[
      '77e99954-40fd-44e6-81b7-4fc23153b529'
    ]),
    ('{sales-and-purchase-ledgers,receivables-and-payables-management}', ARRAY[
      '7cd0e55f-11e4-412b-b1bc-735454fe171f', '9eeb8429-c0a8-4214-a6c3-7f2a8de644f8'
    ]),
    ('{sales-and-purchase-ledgers,revenue-from-contracts}', ARRAY[
      'a824bdaa-c8e9-4fcb-a49a-269deb3f3bc4'
    ]),
    ('{sales-and-purchase-ledgers,value-added-tax}', ARRAY[
      '4a405e67-b3dc-4954-83dd-7816f541cba1', 'fd61fc1a-a092-459a-942f-a620f06be6ce'
    ]),
    ('{sampling}', ARRAY[
      '45b8c781-4ef8-4bc2-b41e-0f6eb87c3928'
    ]),
    ('{sampling,data-analytics-in-audit}', ARRAY[
      '0561831e-dde8-4b10-a0e6-03fb26e2fac8'
    ]),
    ('{service-costing}', ARRAY[
      '1d65b6ab-5e13-47f5-8a8a-c3fd92dd5c31', '259f5005-91b2-40e3-987e-7cad2eee21b6', 'c417212d-c302-485f-80d8-dd199cfb3f10'
    ]),
    ('{service-costing,performance-measurement}', ARRAY[
      'bc67627f-9e13-4da8-ba04-c58db91b0904'
    ]),
    ('{share-based-payment}', ARRAY[
      '07be793c-4468-4eb9-b10a-458492e63969', 'bf6aab32-7d18-4966-b65a-0835180d8779', 'c35184a2-5544-4e0e-a728-3d97d20485e9'
    ]),
    ('{share-based-payment,us-federal-individual-tax}', ARRAY[
      'b4a060be-9cab-4268-aae9-d9d181800928'
    ]),
    ('{sources-of-finance}', ARRAY[
      '1484872b-7d38-435f-9627-f231cf05a288', '15207870-bd51-4fe0-8b85-936c86da2a01', '1655680d-8676-477f-919e-2e56819ff922',
      '1adfaa47-41f0-4a7f-bca5-67442aaa57f3', '25f6098f-0d30-49cd-af63-9ce2624c7dbc', '26894f80-16fb-42b5-83af-52f0cb1bf17d',
      '28ce7c97-4547-4120-8377-2693d724d336', '2c4bf00f-7b21-465a-928d-c9dc08d6201b', '3203445c-1d56-41e7-b94b-31de493bffe5',
      '33e13fc9-8e97-4ef0-9e4c-4ce2575418a9', '3a474332-97ed-4403-a7ea-3a5ec3ab41ba', '3c3d821c-1368-495f-b6e7-1519b450bc93',
      '45682a68-a25b-4872-8cd5-db56b322d979', '46090d82-1c80-4de3-af27-9975b907bc56', '498035ff-7849-4cc6-81a1-fc4d90b7397b',
      '54933e5c-20bc-4076-a748-1f76045c8a2f', '5becb42d-6dcd-43d4-ae08-8eebfbb4eb34', '5edd002e-80f9-4757-a508-d735e9aa1718',
      '631afd35-44d5-4c6f-aec5-0aca768c16cd', '6fb73654-02bb-49bd-bb02-27ec35e1e50e', '70b9330f-ba38-4728-b902-da18507474f1',
      '71286937-0f00-4ea9-a656-74450463490d', '7198fcac-9223-4842-a356-3efc00443754', '73e67cff-4fa7-4163-8947-4c2c5448fd62',
      '7782de5b-13e0-4cb0-9f27-2f30e61640f0', '7958b5a4-9b43-4248-8f31-9e6eccc8d5a0', '81359ce4-550c-496a-a2f2-47a860af451c',
      '879d1d74-49de-4d3a-a151-59e8b0abbcda', '88e6d734-4698-4639-a2d5-28d1a31d6013', '8ff7ac3d-03a2-4025-818a-86a18ab19639',
      '92bc43e1-aee5-4e0c-8371-b2e01bf5d84e', '9dd9ad77-9ef4-4a1c-94b8-58ece1408a6b', 'a1913286-ebd8-4ba1-a617-c7f33b94e95d',
      'a3acabba-6224-4476-a4a9-ed0dffb24a1e', 'aa33691c-6986-4687-9232-ae766845da82', 'bf552b42-8209-4787-96e8-64abc5739431',
      'c41daf5e-5ab1-4165-8d4d-883aca827a63', 'd42148af-5a89-4156-a094-73eca8b00b13', 'd9cafb0a-d239-461b-8e74-5e69fb00734d',
      'dca6a1ae-5d2d-4307-8b01-d6ad03f0c8e8', 'dcad49ad-6157-4696-9015-7a29f183498f', 'e98c55f2-9bf5-4007-97e2-578581f0a335',
      'efdb80cf-5a30-48c7-8632-f760c8dded90', 'f4304e43-ab8e-4bf7-aaec-239ea4cd7cd4', 'fb34b4d8-17d4-43b3-a4a9-8bd2aa8e1384'
    ]),
    ('{sources-of-finance,bond-markets}', ARRAY[
      '05e264e8-b77a-424a-9bdb-d29717216e7d', 'd444dd68-5bed-48eb-b72d-80c8ab0d8269', 'f0027c31-2651-40d9-9ca6-47a91122a84f'
    ]),
    ('{sources-of-finance,business-law-companies}', ARRAY[
      '72ec6bbb-adb7-483e-aa34-868ec694e26a'
    ]),
    ('{sources-of-finance,capital-structure}', ARRAY[
      '0941f8a1-9e45-41fe-bd79-6cacbb30d4c4', 'e6c87102-fb64-48e7-959d-7d8cf3c1b4ae', 'fb5916cb-eb8f-4f01-b03a-ab8f0c55ddec'
    ]),
    ('{sources-of-finance,corporate-reconstruction}', ARRAY[
      '56b7c399-f2dc-451c-9742-adea93c0df97'
    ]),
    ('{sources-of-finance,equity-markets}', ARRAY[
      '23ff00b9-9d08-4dc4-9e17-202cb310a3be', 'c33a1fd3-bd65-4652-85ad-05fdaaf08ef8', 'da1e90d4-5f83-42f7-9113-42996c41a8a6'
    ]),
    ('{sources-of-finance,financial-instruments}', ARRAY[
      '3b6d1034-530c-4e75-b3ed-1bb97900ac22', '9eba6a8a-a256-4bd6-8341-fa7df78ac2a3', 'a3611dfe-853d-45c4-a657-39cfbb2dbe9c',
      'c2cba7a4-5839-4c95-895c-9b640ef8a39b', 'e23d53d6-d41e-4249-9bbb-bda1e07d3eab'
    ]),
    ('{sources-of-finance,financial-regulation}', ARRAY[
      '9e35ba38-bfe5-4842-9448-9a94d705341a'
    ]),
    ('{sources-of-finance,foreign-exchange-risk}', ARRAY[
      '41fc61e0-1452-4205-91e4-035d9f4dd0e9'
    ]),
    ('{sources-of-finance,interest-rate-risk}', ARRAY[
      'dda65948-df05-4b77-a574-c5d065e4ef37'
    ]),
    ('{sources-of-finance,investment-portfolios}', ARRAY[
      '272af561-18dc-440a-869e-64779f2954cf'
    ]),
    ('{sources-of-finance,working-capital-management}', ARRAY[
      '8fe986a1-118e-426a-8a4e-06866b90b028', 'dc9808b7-dbb6-4779-aba7-bc1fa7539360'
    ]),
    ('{standard-costing}', ARRAY[
      '00e61f77-d3c0-4220-ba4e-042fbb619ce5'
    ]),
    ('{standard-costing,variance-analysis,performance-measurement}', ARRAY[
      'a250bc15-023a-4868-b95a-5642995a67d8'
    ]),
    ('{statement-of-cash-flows}', ARRAY[
      '0d3eec88-493b-468a-bfbf-af239643b287', '0e9f4c30-d12f-40ee-ac63-01ce37aa39d2', '403b5ae7-133f-4abe-9760-f9f7b15d5090',
      '7a94d309-fae1-4072-a15b-65b65606b664', '99898745-91eb-46c9-87c5-9ed9eea885d9'
    ]),
    ('{statement-of-cash-flows,cash-management}', ARRAY[
      '895f3fa9-3074-465e-a6c5-d5a47617fe2a', 'b033353e-66e7-47eb-8ed3-62dadcaa2cbe'
    ]),
    ('{statement-of-cash-flows,group-accounts-and-consolidation,interpretation-of-financial-statements}', ARRAY[
      '9258e11f-9f7a-4b6b-9887-bd4387cbb542', 'a575bc9d-b8ab-4d0c-8d3f-faeef583ecfa'
    ]),
    ('{statement-of-cash-flows,interpretation-of-financial-statements}', ARRAY[
      '5b78b18b-e3d7-4bd1-a0bc-3c9c425bd373'
    ]),
    ('{statement-of-changes-in-equity}', ARRAY[
      '00902beb-329a-48c7-9952-1954a508f8a5', '08d4fe06-772f-4dfe-b658-9da89dc417b7', '0cb2aeb5-a412-48ee-ba9d-ad809edae394',
      '166ceefc-d2cf-4990-88e4-daca8dfbbbe7', '254c004d-92dc-45a0-941c-696edc49274e', '64d17312-fa35-4a39-a1d8-b5eeda9ce740',
      '71dc0a9c-981a-4100-bb85-06efdbd4228a', '84b46f9a-6c80-490a-963b-ffbb9965e7b6', '9d1342d7-5ce0-4730-81b3-0b06d5fc34bc',
      '9f52646f-efaa-4724-b28f-04d5df1466ad', 'ac56b42e-5ae6-42c9-ade3-928e14356d33', 'af4a7bb2-a07a-4399-b4a3-6a15ed0da93b',
      'd7b9e827-d847-47cb-92c6-28e97c2556ba', 'db8d9764-be7e-4b9f-8830-c5bfeb6b8a5f', 'dd8558e4-b362-4beb-bc28-719611fac3a4',
      'ed133223-ab4c-4fc5-966b-574b75b27cd5', 'edceb991-22df-4d6b-9993-b1d6d26cfbbd', 'fd5782c4-a899-4ee9-8874-aa21325ab3ee'
    ]),
    ('{statement-of-changes-in-equity,business-law-companies}', ARRAY[
      'b16451f4-135b-4a85-a6e0-74f5f78ed609'
    ]),
    ('{statement-of-changes-in-equity,dividend-policy}', ARRAY[
      '275b7c1e-d78e-4459-8acb-598c8e53a0d6', 'ab85131c-df35-477d-8ae4-d818c0bd17b2'
    ]),
    ('{statement-of-changes-in-equity,financial-instruments}', ARRAY[
      'de57a2df-bd27-46db-a104-06add8190d52'
    ]),
    ('{statement-of-changes-in-equity,sources-of-finance}', ARRAY[
      '8a4443f7-2e29-404f-865d-a1c8be61449b'
    ]),
    ('{statement-of-financial-position}', ARRAY[
      '162e3606-d5a7-4a88-8cca-fdc40de055ca', '3b555f84-dfe2-4b34-87cc-fad993f31b8f', '3e074403-8752-4e8f-a52c-43519ad748f7',
      '4dfd24c9-3a47-4fd1-9a6d-fbbff773d775', '67cd6b94-454b-4a38-a7f2-45433938250d', '77dcd901-3655-44e0-89bf-20701b4c3aee',
      '7b3049c2-2bd1-43bb-b8bb-ab09986da19b', '8fa6a574-16c1-47a9-9713-d4829f81c1a4', 'a6db393c-0ae9-468f-946b-cfb8c42acfe6',
      'a87b6fe4-ff2f-497e-8924-329d2fdefc52', 'c5ecd9d7-6fe2-4050-a7b4-324e22a32f61', 'caa48dd6-44a5-4237-9258-a639e81779f8'
    ]),
    ('{statement-of-financial-position,events-after-the-reporting-period}', ARRAY[
      '0e80817e-6190-46a7-818b-1c40ee6ea87b'
    ]),
    ('{statement-of-financial-position,going-concern}', ARRAY[
      'ca3a12c1-f843-4a97-b507-9f80eefe0350'
    ]),
    ('{statement-of-financial-position,leases}', ARRAY[
      'f92186dc-b05b-4122-95e4-b0645fb3c7c4'
    ]),
    ('{statement-of-financial-position,statement-of-profit-or-loss}', ARRAY[
      '1dcae15f-f79a-4ab6-a5be-efae2d28e917', 'bf2a3c57-a53c-4dc9-8607-8f0914e91674', 'e635473b-7200-4f46-bd97-b203d0992cdb',
      'fc45f9fa-a7c9-4c0f-abbf-0138546752d5'
    ]),
    ('{statement-of-financial-position,statement-of-profit-or-loss,accruals-and-prepayments}', ARRAY[
      '1d182f0c-8e44-43dd-9e9a-cb6a12ba3986'
    ]),
    ('{statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows}', ARRAY[
      '620be85c-72ae-4c5b-8e2a-6450aa73c60b'
    ]),
    ('{statement-of-profit-or-loss}', ARRAY[
      '0d069f03-d26d-4229-a7ee-0e10bc372364', '0feda44d-c1b0-4b0b-884c-41dfb4df73dc', '13b0f042-f003-4a51-b2e5-73da6bc088c0',
      '187ee70b-e901-4177-9742-28cc5a130ab0', '1f85b479-05ed-4d88-9d2f-d47e4b75c5e0', '5147c8ff-2d74-4ea9-80f9-7adaed516a0b',
      '6244549b-327c-4a36-92a5-d6e1f9f25f09', '79e323b9-1e4b-4dbd-aaf6-8bf81746d8c0', '848e25e7-2c7f-4220-84ce-98a5f88c1916',
      'a52f2070-3f14-4ca0-8c8c-3373921494b0', 'a66eefe7-c183-466f-acd5-089781b89274', 'b99d2844-8b41-46de-b201-46c25f8611b5',
      'c470df92-cb7e-449a-93ce-4113ad638faa', 'c70a1ea4-4ada-45e1-b389-fa17f8f1ca0a', 'cdb7a5d7-2ffa-4b3f-b78a-59afbca693f1',
      'cf4db810-8262-4f76-9473-69617e428583', 'e54bd5cb-f6a0-4195-b0f0-2c87e11fc1cd'
    ]),
    ('{statement-of-profit-or-loss,interpretation-of-financial-statements}', ARRAY[
      '288a46ae-b723-44f1-a376-8a9cd2f54e6c', '630c276e-6dea-4b39-af25-5fe031f4882d', '72c4e586-cbca-449d-a0e8-35133d3b0cb9',
      '8a157fd6-4d23-4a82-855d-775faf95a4c3', 'a8f975d9-744a-4f58-8e63-72b739699ab6', 'c1f54178-937f-474b-8c9f-d8fdb5623de4'
    ]),
    ('{statement-of-profit-or-loss,statement-of-financial-position}', ARRAY[
      '962e3a7e-1daa-46cd-89b1-d2759993fb90'
    ]),
    ('{statement-of-profit-or-loss,statement-of-financial-position,events-after-the-reporting-period}', ARRAY[
      'b657f627-384d-4293-841f-f213b08fac92'
    ]),
    ('{strategy-and-strategic-analysis}', ARRAY[
      '033c52af-8535-4b7f-b539-ac0b7a6ba660', '06e9a74d-a493-4453-afe6-d584ead2ecb0', '0d1278c9-1422-42f9-9e6f-06a1db11ff36',
      '541ebabb-5dd3-4a91-97f1-9827d2e0d671', '63e49ea2-db27-49ca-9637-50a3adf45827', '66dc38fe-0b8c-4188-9427-a2a80776a931',
      '9da98c9b-9a73-4729-8809-d9f8050b1631', 'a5c969f7-1c52-44f4-a44a-7042a800fa27', 'f343e617-b1b4-473d-b309-31f7287b91d4',
      'f6305d26-228e-4263-bccc-b0217b41b15a'
    ]),
    ('{strategy-and-strategic-analysis,budgeting}', ARRAY[
      'e2b8329e-84b9-477f-95ee-241985636bfc'
    ]),
    ('{strategy-and-strategic-analysis,competitive-strategy}', ARRAY[
      'baa60cac-379c-43ec-8cb7-b41da6a1899a'
    ]),
    ('{strategy-and-strategic-analysis,digital-transformation}', ARRAY[
      '9e8d7fa1-6714-4cc2-9858-f0c04b2649fb'
    ]),
    ('{strategy-and-strategic-analysis,financial-management-objectives}', ARRAY[
      '34a0ab3c-f791-49e4-b1e5-02cad5196079'
    ]),
    ('{strategy-and-strategic-analysis,operations-and-supply-chain}', ARRAY[
      'da5a9db7-0b43-4409-bec6-f3cd22204068'
    ]),
    ('{sustainability-and-esg}', ARRAY[
      '8c7d24ed-fe72-409f-95ee-6623df182520', 'c5d1e004-86c9-4471-b595-185467c6d7a4'
    ]),
    ('{sustainability-and-esg,investment-portfolios}', ARRAY[
      '56c25e35-7520-4377-9069-018d543414bb', 'eeb48753-7bfd-4d78-bba1-90618b3dcbf8'
    ]),
    ('{tax-administration-and-compliance}', ARRAY[
      '216ec714-6707-4042-9b5d-721f758b8e7a', '3ad63e86-04d6-4a71-aa10-3c518333f265', '5ab525ef-8be7-4241-aef5-32dea61c972a',
      '7d377ce7-8dd0-47aa-9322-1d4a513f71ac'
    ]),
    ('{tax-ethics,tax-administration-and-compliance}', ARRAY[
      '102dd401-2b5b-4ef2-80cf-a1e2a320aff7'
    ]),
    ('{tax-ethics,tax-planning}', ARRAY[
      'ccec897e-0686-4404-8ba6-b4f3647943b7'
    ]),
    ('{tax-planning}', ARRAY[
      '2b45fe78-e844-4a33-ae44-c82b666def60', '90b13f62-3f43-4e2d-918b-9c50993569f6', 'a2c542f4-fdfb-4470-8422-ecca8bde3f35'
    ]),
    ('{tax-planning,cost-of-capital}', ARRAY[
      '9402d01b-0cee-4037-8b3a-dac4e6cede83'
    ]),
    ('{tax-planning,tax-ethics}', ARRAY[
      'b0d881f5-1c43-4fc4-a654-656247c9342c'
    ]),
    ('{tax-principles-and-systems}', ARRAY[
      '0254c156-e274-46db-9dd6-62967dce9f73', '0a98d46d-59c8-4446-bb5b-39a81f892a7c', '61af7269-1176-42da-bef4-aab993e9479b',
      'a4932648-6e0d-45bf-abcd-e7fbc98ed119', 'd5305272-f929-4322-b68a-c67e5bb47445'
    ]),
    ('{tax-principles-and-systems,microeconomics}', ARRAY[
      'd7d69446-ed07-4664-8160-8ef87d7b5153'
    ]),
    ('{trading-and-technical-analysis}', ARRAY[
      '2f249864-96bf-44d4-877a-ecad58ba5646', '48dc5ccc-6710-44d3-89be-83ee83b89462', '5a3cffd5-4602-4275-a4a5-447cdff29a69',
      '604214ca-6833-4d24-8e00-7ffc7c5d6455', '6043ef06-b0d9-48f5-b084-8300afef27a6', '6942da68-93b2-46a4-938e-8991d3fc7a05',
      '6be9633b-6150-4129-b966-661019f1adf6', '6d686f3e-3103-41a3-88e6-a0a47bd9d417', '7640e737-4f99-46e5-9d85-7515e63e2e54',
      '8015bd00-3bcb-42ce-a4fa-1952efb43194', 'a64d08df-ed93-4356-920d-23d0331c17a6', 'b2f54cda-5510-45fa-9218-fc94347c4578',
      'c991c00d-fcbd-4968-8d94-2a3f9518d6fb', 'dca735d1-a0cd-4d78-a31c-f27a3c853a7f', 'e0e97886-b8e8-4eed-a877-60f2d05a03a5',
      'e17511db-2651-4ce1-b186-20b26a09785d', 'e47fcb48-efb7-42f6-88d0-6eb2ffd64d66'
    ]),
    ('{trading-and-technical-analysis,financial-regulation}', ARRAY[
      '89f3c478-ddb5-4677-bb71-8cf558e90bfc'
    ]),
    ('{trading-and-technical-analysis,foreign-exchange-risk}', ARRAY[
      'ef21f766-e2e2-4aba-948d-ef94b2356abf'
    ]),
    ('{treasury-management}', ARRAY[
      '999a4be0-f4e5-401d-8aad-ae8d370ddecd'
    ]),
    ('{treasury-management,internal-controls,cash-management}', ARRAY[
      '1f50e0a0-87de-4da8-b6d6-ef69116d70fd'
    ]),
    ('{trial-balance}', ARRAY[
      '0efcc864-daae-44e5-a2bd-c967f362610e', '1766ac3f-16eb-4bae-9f2a-ded7f0e476cf', '7e7300cf-de49-4d63-9148-4c35d14f6ad5',
      '7e7f9d1c-5b9c-4ca2-af38-a438c6526fb3', 'c061ccca-319c-49f2-ab79-70bddd000e85'
    ]),
    ('{trial-balance,journals-and-error-correction}', ARRAY[
      '31eb1490-1c8f-4be6-be64-fb4381e2a63a', 'b4780739-1ee2-4ea6-994d-dda633aade72', 'c681eb3b-5a95-4fe1-8df1-9c048eb87069',
      'ec618b44-14bb-470c-9743-9efcba9b28bf'
    ]),
    ('{us-federal-entity-tax}', ARRAY[
      'afd93c81-53c7-4a8a-97fa-d8145dc56817'
    ]),
    ('{us-federal-individual-tax}', ARRAY[
      '542a89b8-b565-482e-a7a9-1cb331180f0b', 'f4158b1c-083b-48d0-8e1a-350d1a062611'
    ]),
    ('{us-gaap-for-state-and-local-government}', ARRAY[
      '1febc766-dbde-4649-a176-f82ff515cad4', 'ddb4b1cd-99da-4a08-9a2b-4c127a27f525', 'df0ecdad-179d-4c72-acdf-00a0b779bd8e'
    ]),
    ('{us-property-transactions-and-basis,capital-gains-tax}', ARRAY[
      'ddedc95c-da04-471e-a5c1-4853179501cf'
    ]),
    ('{us-property-transactions-and-basis,depreciation}', ARRAY[
      'a4f2cf0b-a28b-4750-b380-8a4998c8761c'
    ]),
    ('{value-added-tax}', ARRAY[
      '0ff42a95-c628-4c51-95cb-9ef5c7a4ef80', 'ed7f88ef-f7bc-421b-ad2b-cb3321475b0e'
    ]),
    ('{value-added-tax,indirect-taxes-general}', ARRAY[
      '774cbe74-9d9d-496b-8790-2a47ce4a8974'
    ]),
    ('{variance-analysis}', ARRAY[
      '04339859-ac95-4ab2-8457-bb0ed4d8a3e4', '286f8b76-e5d1-4740-ac66-e0528ec31922', '537506f6-c568-4b25-b46f-9604e7a6b633',
      '5532816e-393e-492c-a7a6-4dca1f2f16b1', '615d95b5-4b33-4737-a42c-b1542ea7593d', '63912f01-8bfd-4d68-8ff0-e0f42065820b',
      '75209e74-0911-443c-aff3-85b6f184cad1', '76f21aea-7c4e-4961-ae45-08f77874a580', '7e98ea28-39ac-4922-bcf0-783462fdec49',
      '89cb11db-3681-4f00-ac10-1e670578b401', '8c25273a-dbe5-47eb-92f8-433404cc209b', 'd030e141-ce3d-4aac-8f07-46376eb9149e',
      'd554505a-3058-463a-99a7-769e50cee864'
    ]),
    ('{variance-analysis,investment-appraisal-npv-and-irr,performance-measurement}', ARRAY[
      '32729178-6256-4a39-ad62-26cc807886aa'
    ]),
    ('{variance-analysis,performance-measurement}', ARRAY[
      'd016bf8b-d028-40ed-a3b2-930e5f093684'
    ]),
    ('{withholding-and-payroll-taxes}', ARRAY[
      '1c6c37a6-bdad-481c-80f8-d64c9b894ece', '72faa22f-e8ea-46e3-913a-7ed6337d93a6', '84f12a77-d3ba-4422-9a03-0008ec935532',
      '89cfc75d-a982-45a6-ab4d-5fcb1008b2c8', '96d073eb-6b70-4f4e-9348-f4c6065168f8', 'd442eda2-9366-4c03-99f6-074022371c8e'
    ]),
    ('{withholding-and-payroll-taxes,accruals-and-prepayments}', ARRAY[
      '3f2f8190-a9d6-4126-a684-cd70e119b000'
    ]),
    ('{withholding-and-payroll-taxes,income-tax}', ARRAY[
      '232352e7-5178-45b1-ac27-d52c2e459e52', 'dc750865-c7d8-4fe7-a6ba-5f18be729197'
    ]),
    ('{withholding-and-payroll-taxes,journals-and-error-correction}', ARRAY[
      '0fe4ad0c-8cd4-4e4b-839e-3bf8fc2ca88e'
    ]),
    ('{withholding-and-payroll-taxes,materials-and-labour-costs}', ARRAY[
      '35a74b31-51c7-41f7-a45d-eb4fa21a7b71', 'eca0997b-ef2b-445d-a770-cb977c67d69d', 'f56b3050-0856-4b02-963f-da7c96148617'
    ]),
    ('{working-capital-management}', ARRAY[
      '10159f5d-ec14-4e27-af52-34c533663325', '1547bd47-3215-4741-8dcb-37d93fe5f9b5', '24e84d38-a31f-4a9b-9444-1ecc8087f8ca',
      '256f81c0-5c82-4ad1-9784-11753d213496', '3a6ad15e-97f2-4876-8052-7c46bdf6743f', '535a00f0-d73f-4989-bf8c-fdbb8edb4c24',
      '575d51dd-8c45-414d-b1b0-518fac679d99', '5e5f1cb6-3011-4376-aa66-28042af9833e', '83bfe1b3-545c-4fa5-bdef-25bf9d2f076f',
      '8ead619b-11f7-4832-ba57-f71e2c439a0c', '9d8e738f-ac09-49b2-82b6-07ec53f8f51f', 'b1e17a71-5a8e-4b90-99c0-b47127884991',
      'cdfdbc0f-fb27-4ba2-925f-09a666d7b4a9', 'fd96617e-afa5-41c7-ac0a-fdb8da0be55f'
    ]),
    ('{working-capital-management,interpretation-of-financial-statements}', ARRAY[
      'b90528a0-a661-4989-8e5d-cd4818fe1359'
    ]),
    ('{working-capital-management,inventory-control}', ARRAY[
      '5614ed54-e6dc-418e-99a6-159d08898e24', 'e2746677-4d7a-4df7-a9be-6a4648e1d253'
    ]),
    ('{working-capital-management,sources-of-finance}', ARRAY[
      '93ea1a24-f10f-4ff0-9dae-d9b5ff7e9a7f'
    ]),
    ('{written-representations}', ARRAY[
      'eb6f5a78-4d3b-48d1-ab29-5312d7a07650'
    ])
) AS g(topics, ids);

INSERT INTO tp2_sets (id, topics)
SELECT unnest(g.ids), g.topics::text[] FROM (VALUES
    ('{accounting-principles-and-concepts}', ARRAY[
      '52e90449-7aed-4445-ac76-b8f0f2bf3486', '82a862ef-2eb5-4935-8f06-cae3a607c490', '89e3ccd8-b4c4-462f-879d-c1e1bede7696'
    ]),
    ('{accruals-and-prepayments}', ARRAY[
      '0f80a008-66f9-4d18-af05-e1e146985926', '59fcd2e7-8159-4950-aefa-ea249f8f4a4b', 'f38427e1-528c-4bea-a6e4-56b60f9118fb'
    ]),
    ('{activity-based-costing,modern-costing-techniques-target-life-cycle-throughput}', ARRAY[
      '46d7ef1d-77a7-422d-9f9f-1c393c2ca32e', 'b3a9f4c1-a01d-4296-9602-a0c3509e958d'
    ]),
    ('{audit-evidence-and-procedures}', ARRAY[
      '238b8c38-be61-4707-8cc4-fa259ee7534d', 'b2ed9cf6-cc24-4c83-8b22-c4d03bee8dda', 'f4de7d0c-9e5f-4ff7-8184-f89784954af0'
    ]),
    ('{audit-framework-and-regulation}', ARRAY[
      '3ac575e3-c760-4634-9100-ac0136ff2266', '426330d3-756f-4345-87f9-68699ca0f60f', '8e2bb971-4e81-483f-b6ae-3931fcd1d136'
    ]),
    ('{audit-of-specific-balances}', ARRAY[
      '070ed304-a2c8-4f27-ae44-96a9751403bb'
    ]),
    ('{audit-planning-and-risk-assessment}', ARRAY[
      '19252952-a986-4866-9298-4cb5c8563fec', '2be04967-ba10-443f-a9b4-a4aa5a1b6b4a', 'a70487cb-a6bc-440b-b4b9-cde818adfbcc'
    ]),
    ('{audit-reports}', ARRAY[
      '35fe615a-c747-49d1-9a3c-acdf5d62444b'
    ]),
    ('{bank-reconciliations}', ARRAY[
      '48818b8b-f0eb-4b55-aff5-b456f5e4cb5c', '8eb3475b-5cbf-436c-b7bf-33572bc99b6d', 'b4e26ed0-1b07-4071-9dff-518791789ae8'
    ]),
    ('{bank-reconciliations,books-of-prime-entry}', ARRAY[
      'bb011ce5-12d8-4482-92a4-20636aa6e195'
    ]),
    ('{bank-reconciliations,control-accounts}', ARRAY[
      '9a76ae6c-50e9-41a7-84df-fb04b32b161b', 'ef44862d-ec38-4828-b5e8-c3828c361f40'
    ]),
    ('{books-of-prime-entry}', ARRAY[
      '3357f41f-46a0-418c-9aab-55c5aa2cbf56', '348318fc-edc7-4f6d-a040-3c90d95625a6', '4fdb4de5-701d-4ea2-ad99-f2a7ba27a7f1',
      '6a0a07d8-cdd8-44df-ada5-4a5c839850ea', '6c64a87e-1356-4083-adc3-29e3cade0696', '7a586ff9-5283-4609-bb2b-5b2805c10b21',
      '858c7222-9781-4d12-bf61-a6eb9c5d8554', '9ba29260-9443-4089-b5e1-15404eff1e2e', 'a989dec4-07f9-41a3-9f4e-4d663cafb940',
      'cbdc15cf-245e-4e02-a363-bac47dd475cd', 'db973932-de28-4ba7-b7cf-c8789536ce71', 'df7746c4-9186-488b-9510-0efc5c6a7e0e'
    ]),
    ('{books-of-prime-entry,bank-reconciliations}', ARRAY[
      '6c0078a2-bf51-43f4-8901-5493a4f19b62', 'c6e8f224-7b55-40d1-9891-e43af0659882'
    ]),
    ('{budgeting}', ARRAY[
      '192fc882-1d2e-4a5d-b89a-f36cef37bbc7', 'd1434efe-02a9-41b8-b6dc-5afcae5e51f9', 'eb4e237e-a661-4e92-824d-9677fdbc8980'
    ]),
    ('{budgeting,variance-analysis}', ARRAY[
      '2f22ff71-799b-4171-b1ab-3c278e58e9e0', 'ac5ef0ad-657b-43e1-be4c-94294f794786'
    ]),
    ('{cash-management}', ARRAY[
      '1ee1cbaf-34d2-4bde-9dec-06a84a5cc2bf', '88d93df8-cb31-4723-a87e-9003c42b3cff'
    ]),
    ('{cash-management,budgeting}', ARRAY[
      'f5325457-f5c1-40f0-8f4b-a2e9801fc3c2'
    ]),
    ('{cash-management,sources-of-finance}', ARRAY[
      'a91f6154-5eb4-4026-aa18-aa34fcd97fc9'
    ]),
    ('{conceptual-framework}', ARRAY[
      '3c7d7ca9-0ee0-4485-ad2e-2c5307c7d281', '4a6bc0c6-ab7c-469f-a566-cb3d81d1f0f1', '4dd0dd36-cdee-44b1-80ca-fa4cc9d326ee',
      '8d7ce7b1-8ee6-4c41-8e28-05d623c68d08', 'a15b436c-7c6b-4491-998b-b92755d540cc', 'd76faaed-35a6-4bc0-9f9c-9197437cefbe'
    ]),
    ('{cost-classification-and-behaviour}', ARRAY[
      '1c76f352-ed4f-4172-b481-daabb56a8a7a', '37169c85-8aac-48e0-bd0b-dbb0908fc12e', '430335ff-1b3d-48ec-bb3b-ee49a153bf31',
      '4aa4a3fe-71b0-473a-8d4b-332728979b1c', '72d420d3-b4c6-458b-b71d-f0ae2bfb7b4c', '765e86f1-9fd4-4712-9d1b-62dd0ad126a8',
      '887e7ec9-a4d5-4470-b9b6-c4f78cec080f', 'b5abfb41-f169-4791-997b-45bae8e6110d', 'fc747ac5-a085-4399-9b8a-c3d49ff9a64b'
    ]),
    ('{cost-classification-and-behaviour,divisional-performance-and-transfer-pricing}', ARRAY[
      '24040df1-c7be-448e-9808-3847eb43c5b5'
    ]),
    ('{cost-classification-and-behaviour,forecasting-techniques}', ARRAY[
      'b2e82222-df80-4539-a754-c412628d6394'
    ]),
    ('{cost-volume-profit-analysis}', ARRAY[
      'dcbec0f6-218c-4576-a851-0d2e3af03122'
    ]),
    ('{cost-volume-profit-analysis,cost-classification-and-behaviour}', ARRAY[
      'c6086c88-55f1-4186-bfda-17db4297ff6b'
    ]),
    ('{data-analytics-for-management-accounting}', ARRAY[
      '077f11fc-8b41-40b1-94b7-72acb07a25a4', '1f110afb-770f-4771-a4ac-a305a47ece66', '23e226ef-9630-4adf-8039-fed21e3c9320',
      '2a45ac93-0a42-432c-870f-b2ee0da06345', '7f81530a-4fbd-4919-95ba-ac8d1d84698e', '853ff7d8-c718-4553-9d3d-7317082e4599',
      'b3312149-af01-4074-acd6-d0efc7a72b39', 'bb76ca5f-aa3d-45ce-901d-e113c2bd4844', 'be439c6b-f79a-4bd0-a63e-a65f2648f04d',
      'cb3cd37c-37f6-42e1-a822-81694811d5df', 'cfd0ff8f-048a-4f87-bb51-605a42806c48'
    ]),
    ('{depreciation}', ARRAY[
      '205524d2-2559-4abe-bb28-173e19915384', '36164e69-19f3-4446-b15a-e22e175eb230', '6b173c12-3430-47eb-a7c2-939ab4b50e5d'
    ]),
    ('{double-entry-bookkeeping}', ARRAY[
      '1f43f9e9-b568-481c-bff8-d4390eb53d81', '397d8b46-d734-42a3-b1c9-dcebda29f866', '62481bef-7730-4696-a00f-e87a3b434b01',
      '6cb4c65d-5970-460a-857d-6ca62c1c6992', '8e411490-bfcb-47a4-b34c-e959b157dbda', '97f041fc-d930-4427-82b5-7233487eada0',
      '9997a92d-9837-4048-9d79-ac8aa978d989', 'c72314b7-a0cc-4bcd-bdb4-a4941bef4de7'
    ]),
    ('{financial-markets-and-institutions}', ARRAY[
      '0e3be913-eb50-42ff-a71f-8656baef7254'
    ]),
    ('{forecasting-techniques}', ARRAY[
      '49d1819b-8b0e-473c-b678-cb5d0bea24ed', '650d8933-128b-43cc-bc75-5bc98c2730b6', '8a593fec-c3bf-46ee-bc6a-3fdf70b7aefa',
      'bd8c4fe0-b663-4f04-9a07-0ae932212929'
    ]),
    ('{foreign-currency}', ARRAY[
      '3b4fde58-e802-46af-a258-175087495cd2'
    ]),
    ('{going-concern,written-representations}', ARRAY[
      '3254304c-8a71-4a7a-96a2-0395afbece80'
    ]),
    ('{information-systems-audit-and-controls}', ARRAY[
      'f19d1a20-dc48-4a9d-81e9-2c11f519570d'
    ]),
    ('{intangible-assets}', ARRAY[
      '1f394b63-c8da-44e9-88df-dd1a06ffff22', '3e548afb-015d-431c-ab88-d7d3866946c1'
    ]),
    ('{internal-audit}', ARRAY[
      '2b4d0483-6913-4615-8f81-28a9e714ac1d'
    ]),
    ('{internal-controls}', ARRAY[
      '329f8d5e-3abc-4841-a315-37d91ee59fb5', '351011bf-d10c-40b5-a91a-4d98b51f7e2b'
    ]),
    ('{internal-controls,audit-evidence-and-procedures}', ARRAY[
      'f244ffa5-6f15-4279-91ea-5704b13014e5'
    ]),
    ('{interpretation-of-financial-statements}', ARRAY[
      '13b348fd-d232-49ae-8259-0def61790c36'
    ]),
    ('{inventory}', ARRAY[
      '2a0411af-be55-49a2-b8cb-5da5c0ae148e', '9b9d8fa4-f1a1-495c-b2d4-6be0fe59a430', 'b90bdb53-67b6-4736-a758-3385b6d66581',
      'fcf0a9cf-9bcf-4673-b803-7418b64ab1a1'
    ]),
    ('{inventory-control}', ARRAY[
      '43ff1ccb-40c9-4ed0-90b9-37579175aece', '4da3633f-159b-418e-95ff-e883fbe434b6', '667f4871-b46a-44e6-b8b8-55e185d810dc',
      '6b6187b1-b569-46df-9358-c6f7f240cdba'
    ]),
    ('{inventory-control,materials-and-labour-costs}', ARRAY[
      'f269462d-8e2e-462e-9484-0dd03c34cce4'
    ]),
    ('{investment-appraisal-npv-and-irr}', ARRAY[
      'f3c94ef9-74f0-47df-a20c-44b52bf0f26a'
    ]),
    ('{irrecoverable-debts-and-allowances}', ARRAY[
      '25a91d6e-ab44-400a-9176-1f13a2355777', '51eee8ad-c512-4e05-ad97-a29c18c96a4a', '6ac9c668-47bc-4db4-bd7f-028e1a5fb143'
    ]),
    ('{job-batch-and-process-costing}', ARRAY[
      '17f9a40f-f6b3-4833-a868-a9c99d37e122', '3a1c0982-840e-4e62-b348-b5dc6c4cfff6', '5165a650-a4f8-4b4a-b6a2-f1c070c2cda5',
      'b924aad5-306d-41a2-bbb1-9ab56428caf8', 'ccd09334-ac8f-44f4-9e19-e8259eb72798', 'df487f4f-519e-4400-983b-ca1c7f04ac31',
      'f8ec727e-fc6e-4075-a5ea-8082a3ef41e4'
    ]),
    ('{job-batch-and-process-costing,service-costing}', ARRAY[
      'ff793d38-f325-43cb-891d-6d14e5b9810d'
    ]),
    ('{journals-and-error-correction}', ARRAY[
      '032656be-5d9e-4aee-8942-ebe48e548bdb'
    ]),
    ('{marginal-costing}', ARRAY[
      '667a99cb-2b10-427c-b8c7-6741fe3ddd48'
    ]),
    ('{marginal-costing,overheads-and-absorption-costing}', ARRAY[
      'ddef6521-924d-4854-8da6-ea808b914bfa', 'eb2147a3-0516-44b5-8551-07b4ffb7a53b'
    ]),
    ('{materiality}', ARRAY[
      '8b08335a-929f-4fe9-b706-05f2078ec969'
    ]),
    ('{materials-and-labour-costs}', ARRAY[
      '1943a9e2-6f9b-4155-94d5-5ea422f6ba21', '1c42aeda-9330-4863-af8e-95a3c39a3eda', '383f4305-4622-4af5-bb50-fe5074564705',
      '9e9ac686-8c81-4db1-ac31-79febefb4704', 'f5edf6f4-d59e-439f-b60a-410d74e3ad93'
    ]),
    ('{materials-and-labour-costs,inventory-control}', ARRAY[
      'd6648089-531e-476c-a442-a3515858f6be'
    ]),
    ('{overheads-and-absorption-costing}', ARRAY[
      '9d20a00f-43c4-4b07-a91a-fb8e763270cc', 'a4cd8d9c-a8b9-4ae5-818e-b0bfb3115b4f', 'ad3b56fd-b201-4c02-9a46-1c9b1f4c265a',
      'b415d03f-0021-4e86-ae33-fc5200921fb5', 'ce1f7814-ddcc-4314-88d5-351d2e24ccfb', 'ec4f0aea-c12a-43f6-85f4-4b2660a98c30'
    ]),
    ('{performance-measurement}', ARRAY[
      '17dd56fd-5246-4312-b95c-32cb222136b1', '5fee53aa-30fc-477b-ae1d-49862ee8736b'
    ]),
    ('{performance-measurement,data-analytics-for-management-accounting}', ARRAY[
      'da959f1c-4b9d-4308-9429-2cd7070ed9fe'
    ]),
    ('{professional-ethics-in-audit}', ARRAY[
      'fbefd49d-53ad-494f-8507-1d75e54ba94e'
    ]),
    ('{property-plant-and-equipment}', ARRAY[
      '47049be0-e5ac-4794-a10c-121f302bb837', 'a2d1ffb3-6279-4d2e-80ee-6fdd0b5e249a', 'cb9e8708-7418-4e5c-9962-a8fa278151e1'
    ]),
    ('{provisions-and-contingencies}', ARRAY[
      '6bcc9c3c-b68c-4527-a13b-51003688f80b', 'ac049fb4-ef91-42a3-bf85-06c5da77d8e7'
    ]),
    ('{provisions-and-contingencies,financial-instruments}', ARRAY[
      '438fa7ae-4ca3-46bc-af36-c1f8c68b1e78'
    ]),
    ('{receivables-and-payables-management}', ARRAY[
      '1f1cfa78-b643-4064-a7d8-e7c981ec958a', '5b0cb2f9-80c6-4606-810b-6c463ac81764', '60b5e2a8-5f2c-4ee3-9dbf-ff707b914d2d'
    ]),
    ('{relevant-costing-and-decisions,investment-appraisal-npv-and-irr}', ARRAY[
      'a53239fe-9a6e-4760-b439-fa87b2162124'
    ]),
    ('{risk-and-uncertainty-in-decisions}', ARRAY[
      '1102be43-0f02-4762-901b-6f558b299209'
    ]),
    ('{sales-and-purchase-ledgers}', ARRAY[
      '52af2a11-9f36-4cb7-9133-97efe8b6a8df', '6a38d0b3-8226-421a-a72d-93ead098395e', 'd30f8d02-b5cf-42ef-ba8f-bda15bf145d7',
      'e1863320-2ff1-4d9d-87d4-ef868512bdcf'
    ]),
    ('{sales-and-purchase-ledgers,value-added-tax}', ARRAY[
      'a0565a66-46e6-4574-a06c-edb9a19c3e04', 'fa260188-0741-4184-97c3-ce1ea6e985ed'
    ]),
    ('{sampling,data-analytics-in-audit}', ARRAY[
      '4b52e354-b17b-4c4c-ad3a-e79a31b508eb'
    ]),
    ('{service-costing}', ARRAY[
      '16f8d828-1d1a-471d-825e-200c7fc59839'
    ]),
    ('{sources-of-finance,capital-structure}', ARRAY[
      '787a3b01-c840-42bd-9439-8b8181789ae8'
    ]),
    ('{standard-costing,variance-analysis}', ARRAY[
      'ad90b03d-325a-46dc-9071-642d00ce7494'
    ]),
    ('{statement-of-cash-flows}', ARRAY[
      '0c5b7f82-d0cb-4b43-a7f1-3f485aa27964', '22713832-6eeb-4adb-aa13-86a805ad5e7e', '7e6dc4e6-fa75-4c0e-b1b0-d9ea00672ea7'
    ]),
    ('{statement-of-changes-in-equity}', ARRAY[
      '1bcfbc07-0ed7-4f6e-ab49-779d47a13ccf'
    ]),
    ('{statement-of-financial-position,statement-of-profit-or-loss}', ARRAY[
      '75e6a77a-6cf8-4393-aac0-1333a1a6ee50'
    ]),
    ('{statement-of-profit-or-loss}', ARRAY[
      '5e301db9-6321-489e-bda4-c9872877757d'
    ]),
    ('{statement-of-profit-or-loss,statement-of-financial-position}', ARRAY[
      'be7061a2-82f2-4082-a75f-f41c0926cb8d'
    ]),
    ('{treasury-management,internal-controls}', ARRAY[
      '29a2ccbc-db3b-4015-8047-6e3ff966e151'
    ]),
    ('{trial-balance}', ARRAY[
      'ddefc3ab-0d08-4356-a985-f351007b2f3e'
    ]),
    ('{trial-balance,journals-and-error-correction}', ARRAY[
      '8693d485-2bb4-4c65-8a64-79f4defd42e8', 'b27085e6-4ecf-401d-a0c4-4763c32d5804', 'd971fce2-1ac3-4e86-b8e7-3fc04e7e661e'
    ]),
    ('{value-added-tax}', ARRAY[
      'b6747198-d769-42ad-8db7-e96dd6e6506b'
    ]),
    ('{variance-analysis,investment-appraisal-npv-and-irr}', ARRAY[
      'f19d538c-44aa-48a5-b690-92995eab6c54'
    ]),
    ('{withholding-and-payroll-taxes}', ARRAY[
      '9b0c9fde-b5ee-469a-b760-50d49491c2f9'
    ]),
    ('{working-capital-management}', ARRAY[
      '1b02c293-d002-43fb-8060-a63fdf5451a5', '2ae5c0cf-c646-49c1-9e57-bd577f7a341f'
    ])
) AS g(topics, ids);

INSERT INTO tp2_papers (slug, topics) VALUES
  ('aat-ld-business-awareness', '{business-organisation-and-structure,business-environment-pestel,business-ethics,sustainability-and-esg,corporate-governance-and-stakeholders,risk-management-enterprise,information-technology-and-cybersecurity,data-analytics-and-ai-in-business,digital-transformation,microeconomics,macroeconomics,business-law-companies,communication-and-professional-skills}'),
  ('aat-ld-financial-accounting-preparing-financial-statements', '{accounting-principles-and-concepts,conceptual-framework,double-entry-bookkeeping,property-plant-and-equipment,depreciation,accruals-and-prepayments,irrecoverable-debts-and-allowances,inventory,control-accounts,bank-reconciliations,journals-and-error-correction,trial-balance,statement-of-financial-position,statement-of-profit-or-loss,business-organisation-and-structure}'),
  ('aat-ld-management-accounting-techniques', '{cost-classification-and-behaviour,materials-and-labour-costs,inventory-control,overheads-and-absorption-costing,activity-based-costing,marginal-costing,job-batch-and-process-costing,service-costing,budgeting,forecasting-techniques,standard-costing,variance-analysis,cost-volume-profit-analysis,limiting-factors-and-linear-programming,investment-appraisal-npv-and-irr,payback-and-arr}'),
  ('aat-ld-tax-processes-for-businesses', '{value-added-tax,indirect-taxes-general,tax-administration-and-compliance,withholding-and-payroll-taxes,national-insurance,tax-ethics}'),
  ('aat-ll-advanced-business-awareness', '{strategy-and-strategic-analysis,business-environment-pestel,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,risk-management-enterprise,performance-measurement,change-management,leadership-and-people-management,data-analytics-and-ai-in-business,information-technology-and-cybersecurity,digital-transformation,communication-and-professional-skills}'),
  ('aat-ll-audit-and-internal-controls', '{internal-controls,fraud-and-error,risk-management-enterprise,information-systems-audit-and-controls,audit-framework-and-regulation,professional-ethics-in-audit,audit-planning-and-risk-assessment,audit-evidence-and-procedures,internal-audit,corporate-governance,data-analytics-in-audit}'),
  ('aat-ll-financial-accounting', '{accounting-principles-and-concepts,conceptual-framework,business-law-companies,property-plant-and-equipment,intangible-assets,impairment-of-assets,inventory,leases,revenue-from-contracts,provisions-and-contingencies,events-after-the-reporting-period,income-taxes-and-deferred-tax,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation,interpretation-of-financial-statements}'),
  ('aat-ll-management-accounting', '{budgeting,forecasting-techniques,standard-costing,variance-analysis,performance-measurement,balanced-scorecard-and-non-financial-measures,marginal-costing,overheads-and-absorption-costing,activity-based-costing,modern-costing-techniques-target-life-cycle-throughput,cost-volume-profit-analysis,relevant-costing-and-decisions,limiting-factors-and-linear-programming,investment-appraisal-npv-and-irr,payback-and-arr,risk-and-uncertainty-in-decisions,data-analytics-for-management-accounting}'),
  ('aat-ll-principles-of-taxation', '{tax-principles-and-systems,income-tax,national-insurance,capital-gains-tax,inheritance-tax,corporation-tax,tax-administration-and-compliance,tax-planning,tax-ethics}'),
  ('aat-ln-introduction-to-bookkeeping', '{accounting-principles-and-concepts,double-entry-bookkeeping,books-of-prime-entry,sales-and-purchase-ledgers,value-added-tax,trial-balance}'),
  ('aat-ln-principles-of-bookkeeping-controls', '{double-entry-bookkeeping,control-accounts,bank-reconciliations,journals-and-error-correction,trial-balance,sales-and-purchase-ledgers,value-added-tax,withholding-and-payroll-taxes,internal-controls}'),
  ('aat-ln-principles-of-costing', '{cost-classification-and-behaviour,materials-and-labour-costs,inventory-control,overheads-and-absorption-costing,job-batch-and-process-costing,service-costing,budgeting,variance-analysis}'),
  ('aat-ln-the-business-environment', '{business-organisation-and-structure,business-environment-pestel,business-law-contract,business-ethics,sustainability-and-esg,communication-and-professional-skills,information-technology-and-cybersecurity,data-analytics-and-ai-in-business,microeconomics,macroeconomics}'),
  ('acca-aa', '{audit-framework-and-regulation,professional-ethics-in-audit,corporate-governance,internal-audit,audit-planning-and-risk-assessment,materiality,fraud-and-error,internal-controls,information-systems-audit-and-controls,audit-evidence-and-procedures,sampling,audit-of-specific-balances,data-analytics-in-audit,going-concern,written-representations,events-after-the-reporting-period,audit-reports}'),
  ('acca-aaa', '{audit-framework-and-regulation,professional-ethics-in-audit,corporate-governance,audit-planning-and-risk-assessment,materiality,fraud-and-error,internal-audit,information-systems-audit-and-controls,audit-evidence-and-procedures,audit-of-specific-balances,data-analytics-in-audit,group-audits,going-concern,written-representations,events-after-the-reporting-period,audit-reports,other-assurance-engagements,sustainability-and-integrated-reporting}'),
  ('acca-afm', '{financial-management-objectives,business-ethics,investment-appraisal-npv-and-irr,capital-rationing,risk-and-uncertainty-in-decisions,cost-of-capital,capital-structure,sources-of-finance,dividend-policy,bond-markets,islamic-finance,international-trade,business-valuation,mergers-and-acquisitions,corporate-reconstruction,treasury-management,market-efficiency,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,derivatives}'),
  ('acca-apm', '{strategy-and-strategic-analysis,business-environment-pestel,performance-measurement,balanced-scorecard-and-non-financial-measures,divisional-performance-and-transfer-pricing,budgeting,risk-and-uncertainty-in-decisions,modern-costing-techniques-target-life-cycle-throughput,environmental-management-accounting,sustainability-and-esg,information-technology-and-cybersecurity,data-analytics-and-ai-in-business,data-analytics-for-management-accounting,leadership-and-people-management,operations-and-supply-chain,corporate-reconstruction}'),
  ('acca-atx', '{tax-principles-and-systems,income-tax,national-insurance,capital-gains-tax,inheritance-tax,corporation-tax,value-added-tax,international-tax,transfer-pricing-tax,tax-administration-and-compliance,tax-planning,tax-ethics}'),
  ('acca-bt', '{business-organisation-and-structure,business-environment-pestel,microeconomics,macroeconomics,market-structures,monetary-and-fiscal-policy,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,leadership-and-people-management,communication-and-professional-skills,marketing,information-technology-and-cybersecurity,data-analytics-and-ai-in-business,internal-controls,internal-audit,fraud-and-error}'),
  ('acca-e1', '{tax-principles-and-systems,income-tax,national-insurance,withholding-and-payroll-taxes,capital-gains-tax,inheritance-tax,corporation-tax,value-added-tax,tax-administration-and-compliance,tax-ethics}'),
  ('acca-e2', '{conceptual-framework,accounting-principles-and-concepts,property-plant-and-equipment,intangible-assets,impairment-of-assets,inventory,leases,revenue-from-contracts,provisions-and-contingencies,events-after-the-reporting-period,financial-instruments,income-taxes-and-deferred-tax,foreign-currency,earnings-per-share,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation,associates-and-joint-arrangements,interpretation-of-financial-statements}'),
  ('acca-e3', '{audit-framework-and-regulation,professional-ethics-in-audit,corporate-governance,risk-management-enterprise,internal-controls,internal-audit,information-systems-audit-and-controls,fraud-and-error,audit-planning-and-risk-assessment,materiality,audit-evidence-and-procedures,sampling,audit-of-specific-balances,data-analytics-in-audit,going-concern,written-representations,audit-reports}'),
  ('acca-e4', '{financial-management-objectives,financial-markets-and-institutions,money-and-capital-markets,equity-markets,bond-markets,derivatives,investment-portfolios,market-efficiency,working-capital-management,cash-management,receivables-and-payables-management,investment-appraisal-npv-and-irr,payback-and-arr,capital-rationing,sources-of-finance,cost-of-capital,capital-structure,dividend-policy,business-valuation,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,islamic-finance,ratio-analysis-for-finance-decisions}'),
  ('acca-e5', '{data-analytics-for-management-accounting,data-analytics-and-ai-in-business,activity-based-costing,modern-costing-techniques-target-life-cycle-throughput,environmental-management-accounting,cost-volume-profit-analysis,limiting-factors-and-linear-programming,pricing-decisions,relevant-costing-and-decisions,risk-and-uncertainty-in-decisions,budgeting,forecasting-techniques,learning-curves,variance-analysis,performance-measurement,divisional-performance-and-transfer-pricing,balanced-scorecard-and-non-financial-measures}'),
  ('acca-fa', '{accounting-principles-and-concepts,conceptual-framework,double-entry-bookkeeping,books-of-prime-entry,sales-and-purchase-ledgers,control-accounts,bank-reconciliations,journals-and-error-correction,trial-balance,accruals-and-prepayments,irrecoverable-debts-and-allowances,inventory,property-plant-and-equipment,depreciation,intangible-assets,provisions-and-contingencies,events-after-the-reporting-period,revenue-from-contracts,value-added-tax,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation,associates-and-joint-arrangements,interpretation-of-financial-statements}'),
  ('acca-fm', '{financial-management-objectives,corporate-governance-and-stakeholders,monetary-and-fiscal-policy,financial-markets-and-institutions,money-and-capital-markets,working-capital-management,cash-management,inventory-control,receivables-and-payables-management,investment-appraisal-npv-and-irr,payback-and-arr,capital-rationing,risk-and-uncertainty-in-decisions,sources-of-finance,islamic-finance,dividend-policy,cost-of-capital,capital-structure,business-valuation,market-efficiency,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,ratio-analysis-for-finance-decisions}'),
  ('acca-fr', '{conceptual-framework,accounting-principles-and-concepts,property-plant-and-equipment,intangible-assets,impairment-of-assets,inventory,leases,revenue-from-contracts,provisions-and-contingencies,events-after-the-reporting-period,financial-instruments,income-taxes-and-deferred-tax,foreign-currency,earnings-per-share,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation,associates-and-joint-arrangements,interpretation-of-financial-statements,not-for-profit-accounting}'),
  ('acca-k1', '{accounting-principles-and-concepts,conceptual-framework,double-entry-bookkeeping,books-of-prime-entry,sales-and-purchase-ledgers,control-accounts,bank-reconciliations,journals-and-error-correction,trial-balance,accruals-and-prepayments,irrecoverable-debts-and-allowances,inventory,property-plant-and-equipment,depreciation,intangible-assets,provisions-and-contingencies,events-after-the-reporting-period,revenue-from-contracts,value-added-tax,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation,interpretation-of-financial-statements}'),
  ('acca-k2', '{cost-classification-and-behaviour,materials-and-labour-costs,inventory-control,overheads-and-absorption-costing,marginal-costing,job-batch-and-process-costing,service-costing,cost-volume-profit-analysis,budgeting,forecasting-techniques,investment-appraisal-npv-and-irr,standard-costing,variance-analysis,performance-measurement,data-analytics-for-management-accounting}'),
  ('acca-k3', '{business-law-contract,business-law-employment,business-law-companies,business-organisation-and-structure,corporate-governance-and-stakeholders,corporate-reconstruction,fraud-and-error,business-ethics,business-law-insolvency}'),
  ('acca-lw', '{business-law-contract,business-law-employment,business-law-companies,business-organisation-and-structure,corporate-governance-and-stakeholders,corporate-reconstruction,fraud-and-error,business-law-insolvency}'),
  ('acca-ma', '{cost-classification-and-behaviour,materials-and-labour-costs,inventory-control,overheads-and-absorption-costing,marginal-costing,job-batch-and-process-costing,service-costing,budgeting,forecasting-techniques,investment-appraisal-npv-and-irr,payback-and-arr,standard-costing,variance-analysis,performance-measurement,balanced-scorecard-and-non-financial-measures,data-analytics-for-management-accounting}'),
  ('acca-pm', '{activity-based-costing,modern-costing-techniques-target-life-cycle-throughput,environmental-management-accounting,cost-volume-profit-analysis,limiting-factors-and-linear-programming,pricing-decisions,relevant-costing-and-decisions,risk-and-uncertainty-in-decisions,budgeting,forecasting-techniques,learning-curves,standard-costing,variance-analysis,performance-measurement,divisional-performance-and-transfer-pricing,balanced-scorecard-and-non-financial-measures,data-analytics-for-management-accounting,information-technology-and-cybersecurity}'),
  ('acca-s1', '{conceptual-framework,business-ethics,group-accounts-and-consolidation,associates-and-joint-arrangements,foreign-currency,financial-instruments,leases,revenue-from-contracts,employee-benefits,share-based-payment,income-taxes-and-deferred-tax,provisions-and-contingencies,impairment-of-assets,intangible-assets,events-after-the-reporting-period,earnings-per-share,statement-of-cash-flows,interpretation-of-financial-statements,sustainability-and-integrated-reporting,sustainability-and-esg}'),
  ('acca-s2', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,corporate-governance-and-stakeholders,corporate-governance,business-ethics,sustainability-and-esg,risk-management-enterprise,internal-controls,leadership-and-people-management,change-management,project-management,information-technology-and-cybersecurity,data-analytics-and-ai-in-business,digital-transformation,marketing,operations-and-supply-chain,performance-measurement,communication-and-professional-skills}'),
  ('acca-saa', '{audit-framework-and-regulation,professional-ethics-in-audit,corporate-governance,audit-planning-and-risk-assessment,materiality,fraud-and-error,internal-audit,information-systems-audit-and-controls,audit-evidence-and-procedures,audit-of-specific-balances,data-analytics-in-audit,group-audits,going-concern,written-representations,events-after-the-reporting-period,audit-reports,other-assurance-engagements,sustainability-and-integrated-reporting}'),
  ('acca-sbl', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,corporate-governance-and-stakeholders,corporate-governance,business-ethics,sustainability-and-esg,risk-management-enterprise,internal-controls,internal-audit,leadership-and-people-management,change-management,project-management,information-technology-and-cybersecurity,data-analytics-and-ai-in-business,digital-transformation,marketing,operations-and-supply-chain,performance-measurement,balanced-scorecard-and-non-financial-measures,investment-appraisal-npv-and-irr,communication-and-professional-skills}'),
  ('acca-sbr', '{conceptual-framework,accounting-principles-and-concepts,business-ethics,group-accounts-and-consolidation,associates-and-joint-arrangements,foreign-currency,financial-instruments,leases,revenue-from-contracts,employee-benefits,share-based-payment,income-taxes-and-deferred-tax,provisions-and-contingencies,impairment-of-assets,property-plant-and-equipment,intangible-assets,events-after-the-reporting-period,earnings-per-share,statement-of-cash-flows,interpretation-of-financial-statements,sustainability-and-integrated-reporting}'),
  ('acca-scf', '{financial-management-objectives,investment-appraisal-npv-and-irr,capital-rationing,risk-and-uncertainty-in-decisions,cost-of-capital,capital-structure,sources-of-finance,dividend-policy,bond-markets,islamic-finance,international-trade,business-valuation,mergers-and-acquisitions,corporate-reconstruction,treasury-management,market-efficiency,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,derivatives}'),
  ('acca-sds', '{data-analytics-and-ai-in-business,data-analytics-for-management-accounting,data-analytics-in-audit,information-technology-and-cybersecurity,digital-transformation,forecasting-techniques,risk-and-uncertainty-in-decisions,business-ethics,project-management,communication-and-professional-skills}'),
  ('acca-spi', '{strategy-and-strategic-analysis,performance-measurement,balanced-scorecard-and-non-financial-measures,divisional-performance-and-transfer-pricing,budgeting,risk-and-uncertainty-in-decisions,modern-costing-techniques-target-life-cycle-throughput,environmental-management-accounting,sustainability-and-esg,data-analytics-and-ai-in-business,data-analytics-for-management-accounting,information-technology-and-cybersecurity,operations-and-supply-chain,corporate-reconstruction}'),
  ('acca-sta', '{tax-principles-and-systems,income-tax,national-insurance,capital-gains-tax,inheritance-tax,corporation-tax,value-added-tax,international-tax,transfer-pricing-tax,tax-administration-and-compliance,tax-planning,tax-ethics}'),
  ('acca-tx', '{tax-principles-and-systems,income-tax,national-insurance,withholding-and-payroll-taxes,capital-gains-tax,inheritance-tax,corporation-tax,value-added-tax,tax-administration-and-compliance,tax-ethics}'),
  ('cima-ba1', '{microeconomics,macroeconomics,market-structures,monetary-and-fiscal-policy,international-trade,economic-indicators,business-environment-pestel,financial-management-objectives,financial-markets-and-institutions,money-and-capital-markets,foreign-exchange-risk}'),
  ('cima-ba2', '{cost-classification-and-behaviour,materials-and-labour-costs,overheads-and-absorption-costing,marginal-costing,job-batch-and-process-costing,service-costing,cost-volume-profit-analysis,budgeting,forecasting-techniques,standard-costing,variance-analysis,performance-measurement,investment-appraisal-npv-and-irr,payback-and-arr,data-analytics-for-management-accounting}'),
  ('cima-ba3', '{accounting-principles-and-concepts,conceptual-framework,double-entry-bookkeeping,books-of-prime-entry,sales-and-purchase-ledgers,control-accounts,bank-reconciliations,journals-and-error-correction,trial-balance,accruals-and-prepayments,irrecoverable-debts-and-allowances,inventory,property-plant-and-equipment,depreciation,intangible-assets,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,interpretation-of-financial-statements,internal-controls}'),
  ('cima-ba4', '{business-ethics,corporate-governance-and-stakeholders,corporate-governance,sustainability-and-esg,business-law-contract,business-law-employment,business-law-companies,business-organisation-and-structure}'),
  ('cima-e1', '{business-organisation-and-structure,business-environment-pestel,financial-management-objectives,digital-transformation,data-analytics-and-ai-in-business,information-technology-and-cybersecurity,operations-and-supply-chain,marketing,leadership-and-people-management,communication-and-professional-skills}'),
  ('cima-e2', '{strategy-and-strategic-analysis,business-environment-pestel,business-organisation-and-structure,leadership-and-people-management,change-management,project-management,digital-transformation,operations-and-supply-chain,performance-measurement,balanced-scorecard-and-non-financial-measures}'),
  ('cima-e3', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,digital-transformation,change-management,leadership-and-people-management,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,marketing,performance-measurement,project-management}'),
  ('cima-f1', '{accounting-principles-and-concepts,conceptual-framework,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,property-plant-and-equipment,intangible-assets,impairment-of-assets,inventory,leases,revenue-from-contracts,provisions-and-contingencies,events-after-the-reporting-period,group-accounts-and-consolidation,tax-principles-and-systems,income-taxes-and-deferred-tax,working-capital-management,cash-management,receivables-and-payables-management}'),
  ('cima-f2', '{conceptual-framework,group-accounts-and-consolidation,associates-and-joint-arrangements,foreign-currency,financial-instruments,leases,revenue-from-contracts,provisions-and-contingencies,employee-benefits,share-based-payment,income-taxes-and-deferred-tax,earnings-per-share,interpretation-of-financial-statements,ratio-analysis-for-finance-decisions,sources-of-finance,cost-of-capital,sustainability-and-integrated-reporting}'),
  ('cima-f3', '{financial-management-objectives,sources-of-finance,capital-structure,cost-of-capital,dividend-policy,equity-markets,bond-markets,market-efficiency,investment-appraisal-npv-and-irr,business-valuation,mergers-and-acquisitions,corporate-reconstruction,international-tax,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,ratio-analysis-for-finance-decisions}'),
  ('cima-mcs', '{strategy-and-strategic-analysis,business-environment-pestel,business-organisation-and-structure,leadership-and-people-management,change-management,project-management,digital-transformation,performance-measurement,balanced-scorecard-and-non-financial-measures,activity-based-costing,modern-costing-techniques-target-life-cycle-throughput,environmental-management-accounting,learning-curves,pricing-decisions,relevant-costing-and-decisions,investment-appraisal-npv-and-irr,risk-and-uncertainty-in-decisions,divisional-performance-and-transfer-pricing,budgeting,conceptual-framework,group-accounts-and-consolidation,associates-and-joint-arrangements,foreign-currency,financial-instruments,leases,revenue-from-contracts,provisions-and-contingencies,employee-benefits,share-based-payment,income-taxes-and-deferred-tax,earnings-per-share,interpretation-of-financial-statements,ratio-analysis-for-finance-decisions,sources-of-finance,cost-of-capital,sustainability-and-integrated-reporting}'),
  ('cima-ocs', '{business-organisation-and-structure,digital-transformation,data-analytics-and-ai-in-business,information-technology-and-cybersecurity,operations-and-supply-chain,marketing,leadership-and-people-management,business-environment-pestel,financial-management-objectives,communication-and-professional-skills,cost-classification-and-behaviour,overheads-and-absorption-costing,marginal-costing,activity-based-costing,budgeting,forecasting-techniques,standard-costing,variance-analysis,relevant-costing-and-decisions,limiting-factors-and-linear-programming,cost-volume-profit-analysis,investment-appraisal-npv-and-irr,risk-and-uncertainty-in-decisions,conceptual-framework,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,property-plant-and-equipment,intangible-assets,inventory,leases,revenue-from-contracts,provisions-and-contingencies,group-accounts-and-consolidation,tax-principles-and-systems,income-taxes-and-deferred-tax,working-capital-management,cash-management,receivables-and-payables-management}'),
  ('cima-p1', '{cost-classification-and-behaviour,overheads-and-absorption-costing,marginal-costing,activity-based-costing,budgeting,forecasting-techniques,standard-costing,variance-analysis,relevant-costing-and-decisions,limiting-factors-and-linear-programming,cost-volume-profit-analysis,investment-appraisal-npv-and-irr,payback-and-arr,risk-and-uncertainty-in-decisions}'),
  ('cima-p2', '{activity-based-costing,modern-costing-techniques-target-life-cycle-throughput,environmental-management-accounting,learning-curves,pricing-decisions,relevant-costing-and-decisions,investment-appraisal-npv-and-irr,risk-and-uncertainty-in-decisions,budgeting,performance-measurement,divisional-performance-and-transfer-pricing,balanced-scorecard-and-non-financial-measures}'),
  ('cima-p3', '{risk-management-enterprise,corporate-governance,internal-controls,internal-audit,fraud-and-error,information-technology-and-cybersecurity,information-systems-audit-and-controls,business-ethics,risk-and-uncertainty-in-decisions,risk-management-and-hedging,foreign-exchange-risk,interest-rate-risk,derivatives}'),
  ('cima-scs', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,digital-transformation,change-management,leadership-and-people-management,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,marketing,performance-measurement,project-management,risk-management-enterprise,corporate-governance,internal-controls,internal-audit,fraud-and-error,information-technology-and-cybersecurity,risk-and-uncertainty-in-decisions,risk-management-and-hedging,foreign-exchange-risk,interest-rate-risk,derivatives,financial-management-objectives,sources-of-finance,capital-structure,cost-of-capital,dividend-policy,market-efficiency,investment-appraisal-npv-and-irr,business-valuation,mergers-and-acquisitions,corporate-reconstruction,international-tax,ratio-analysis-for-finance-decisions}'),
  ('icaew-accounting-fundamentals', '{accounting-principles-and-concepts,conceptual-framework,double-entry-bookkeeping,books-of-prime-entry,sales-and-purchase-ledgers,control-accounts,bank-reconciliations,journals-and-error-correction,trial-balance,accruals-and-prepayments,irrecoverable-debts-and-allowances,inventory,property-plant-and-equipment,depreciation,provisions-and-contingencies,value-added-tax,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation}'),
  ('icaew-assurance-and-risk-fundamentals', '{audit-framework-and-regulation,professional-ethics-in-audit,risk-management-enterprise,internal-controls,information-systems-audit-and-controls,fraud-and-error,internal-audit,audit-planning-and-risk-assessment,materiality,audit-evidence-and-procedures,sampling}'),
  ('icaew-assurance-risk-and-reporting', '{audit-framework-and-regulation,professional-ethics-in-audit,corporate-governance,risk-management-enterprise,audit-planning-and-risk-assessment,materiality,fraud-and-error,internal-controls,audit-evidence-and-procedures,sampling,audit-of-specific-balances,data-analytics-in-audit,going-concern,written-representations,audit-reports,other-assurance-engagements}'),
  ('icaew-business-and-digital-strategy', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,digital-transformation,data-analytics-and-ai-in-business,information-technology-and-cybersecurity,marketing,operations-and-supply-chain,change-management,project-management,leadership-and-people-management,performance-measurement,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg}'),
  ('icaew-business-insight-and-performance', '{business-organisation-and-structure,strategy-and-strategic-analysis,business-environment-pestel,data-analytics-and-ai-in-business,data-analytics-for-management-accounting,cost-classification-and-behaviour,overheads-and-absorption-costing,marginal-costing,cost-volume-profit-analysis,relevant-costing-and-decisions,pricing-decisions,budgeting,variance-analysis,performance-measurement,investment-appraisal-npv-and-irr,working-capital-management,financial-markets-and-institutions}'),
  ('icaew-business-law', '{business-law-contract,business-law-employment,business-law-companies,business-organisation-and-structure,corporate-reconstruction,fraud-and-error,business-law-insolvency}'),
  ('icaew-case-study', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,digital-transformation,data-analytics-and-ai-in-business,marketing,operations-and-supply-chain,change-management,leadership-and-people-management,performance-measurement,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,risk-management-enterprise,communication-and-professional-skills,budgeting,relevant-costing-and-decisions,sources-of-finance,capital-structure,investment-appraisal-npv-and-irr,business-valuation,mergers-and-acquisitions,corporate-reconstruction,working-capital-management,foreign-exchange-risk,risk-management-and-hedging,interpretation-of-financial-statements,ratio-analysis-for-finance-decisions,revenue-from-contracts,group-accounts-and-consolidation,provisions-and-contingencies,impairment-of-assets,audit-evidence-and-procedures,other-assurance-engagements,going-concern,professional-ethics-in-audit,corporation-tax,tax-planning}'),
  ('icaew-corporate-financial-strategy', '{financial-management-objectives,financial-markets-and-institutions,sources-of-finance,cost-of-capital,capital-structure,dividend-policy,investment-appraisal-npv-and-irr,capital-rationing,risk-and-uncertainty-in-decisions,working-capital-management,business-valuation,mergers-and-acquisitions,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,derivatives}'),
  ('icaew-corporate-reporting', '{conceptual-framework,group-accounts-and-consolidation,associates-and-joint-arrangements,foreign-currency,financial-instruments,leases,revenue-from-contracts,employee-benefits,share-based-payment,income-taxes-and-deferred-tax,provisions-and-contingencies,impairment-of-assets,intangible-assets,events-after-the-reporting-period,earnings-per-share,statement-of-cash-flows,interpretation-of-financial-statements,sustainability-and-integrated-reporting,professional-ethics-in-audit,materiality,audit-evidence-and-procedures,data-analytics-in-audit,group-audits,going-concern,audit-reports}'),
  ('icaew-corporate-reporting-data-and-assurance', '{conceptual-framework,accounting-principles-and-concepts,property-plant-and-equipment,intangible-assets,impairment-of-assets,inventory,leases,revenue-from-contracts,provisions-and-contingencies,events-after-the-reporting-period,financial-instruments,income-taxes-and-deferred-tax,foreign-currency,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,group-accounts-and-consolidation,associates-and-joint-arrangements,interpretation-of-financial-statements,data-analytics-in-audit,audit-evidence-and-procedures}'),
  ('icaew-fundamental-case-study', '{business-ethics,sustainability-and-esg,communication-and-professional-skills,accounting-principles-and-concepts,double-entry-bookkeeping,accruals-and-prepayments,irrecoverable-debts-and-allowances,inventory,property-plant-and-equipment,depreciation,bank-reconciliations,control-accounts,statement-of-financial-position,statement-of-profit-or-loss,audit-framework-and-regulation,internal-controls,audit-evidence-and-procedures,risk-management-enterprise,fraud-and-error,business-law-contract,business-law-companies,business-law-employment,tax-principles-and-systems,income-tax,national-insurance,corporation-tax,value-added-tax,business-organisation-and-structure,strategy-and-strategic-analysis,cost-classification-and-behaviour,budgeting,variance-analysis,performance-measurement,cost-volume-profit-analysis,relevant-costing-and-decisions,data-analytics-for-management-accounting}'),
  ('icaew-strategic-business-management', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,digital-transformation,data-analytics-and-ai-in-business,information-technology-and-cybersecurity,marketing,operations-and-supply-chain,international-trade,change-management,project-management,leadership-and-people-management,performance-measurement,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,risk-management-enterprise,sources-of-finance,cost-of-capital,capital-structure,dividend-policy,investment-appraisal-npv-and-irr,business-valuation,mergers-and-acquisitions,corporate-reconstruction,foreign-exchange-risk,interest-rate-risk,risk-management-and-hedging,derivatives,financial-instruments,group-accounts-and-consolidation,interpretation-of-financial-statements,other-assurance-engagements,audit-evidence-and-procedures,tax-planning}'),
  ('icaew-strategic-case-study', '{strategy-and-strategic-analysis,competitive-strategy,business-environment-pestel,digital-transformation,data-analytics-and-ai-in-business,information-technology-and-cybersecurity,marketing,operations-and-supply-chain,international-trade,change-management,project-management,leadership-and-people-management,performance-measurement,balanced-scorecard-and-non-financial-measures,corporate-governance-and-stakeholders,business-ethics,sustainability-and-esg,risk-management-enterprise,communication-and-professional-skills,sources-of-finance,capital-structure,investment-appraisal-npv-and-irr,business-valuation,mergers-and-acquisitions,corporate-reconstruction,working-capital-management,foreign-exchange-risk,risk-management-and-hedging,interpretation-of-financial-statements,ratio-analysis-for-finance-decisions}'),
  ('icaew-sustainability-and-ethics', '{business-ethics,professional-ethics-in-audit,tax-ethics,sustainability-and-esg,sustainability-and-integrated-reporting,corporate-governance-and-stakeholders,communication-and-professional-skills}'),
  ('icaew-tax-compliance-and-planning', '{income-tax,national-insurance,capital-gains-tax,inheritance-tax,corporation-tax,value-added-tax,international-tax,tax-administration-and-compliance,tax-planning,tax-ethics}'),
  ('icaew-tax-fundamentals', '{tax-principles-and-systems,income-tax,national-insurance,withholding-and-payroll-taxes,capital-gains-tax,corporation-tax,value-added-tax,tax-administration-and-compliance,tax-ethics}'),
  ('icaew-technical-case-study', '{group-accounts-and-consolidation,associates-and-joint-arrangements,revenue-from-contracts,leases,financial-instruments,provisions-and-contingencies,impairment-of-assets,income-taxes-and-deferred-tax,employee-benefits,share-based-payment,foreign-currency,events-after-the-reporting-period,earnings-per-share,statement-of-cash-flows,interpretation-of-financial-statements,sustainability-and-integrated-reporting,audit-planning-and-risk-assessment,materiality,audit-evidence-and-procedures,group-audits,going-concern,audit-reports,other-assurance-engagements,professional-ethics-in-audit,data-analytics-in-audit,corporation-tax,international-tax,tax-planning,tax-ethics,business-valuation,investment-appraisal-npv-and-irr,sources-of-finance,cost-of-capital,risk-management-and-hedging,derivatives,business-ethics}'),
  ('us-cpa-aud', '{audit-framework-and-regulation,professional-ethics-in-audit,corporate-governance,audit-planning-and-risk-assessment,materiality,fraud-and-error,internal-controls,information-systems-audit-and-controls,audit-evidence-and-procedures,sampling,audit-of-specific-balances,data-analytics-in-audit,group-audits,going-concern,written-representations,events-after-the-reporting-period,audit-reports,other-assurance-engagements}'),
  ('us-cpa-bar', '{interpretation-of-financial-statements,ratio-analysis-for-finance-decisions,economic-indicators,data-analytics-for-management-accounting,cost-classification-and-behaviour,cost-volume-profit-analysis,relevant-costing-and-decisions,budgeting,forecasting-techniques,variance-analysis,performance-measurement,balanced-scorecard-and-non-financial-measures,investment-appraisal-npv-and-irr,cost-of-capital,business-valuation,risk-management-enterprise,group-accounts-and-consolidation,revenue-from-contracts,leases,share-based-payment,employee-benefits,financial-instruments,derivatives,earnings-per-share,us-gaap-for-state-and-local-government}'),
  ('us-cpa-far', '{conceptual-framework,accounting-principles-and-concepts,journals-and-error-correction,bank-reconciliations,irrecoverable-debts-and-allowances,inventory,property-plant-and-equipment,depreciation,intangible-assets,impairment-of-assets,leases,revenue-from-contracts,provisions-and-contingencies,events-after-the-reporting-period,financial-instruments,income-taxes-and-deferred-tax,foreign-currency,statement-of-financial-position,statement-of-profit-or-loss,statement-of-cash-flows,statement-of-changes-in-equity,us-gaap-for-state-and-local-government,not-for-profit-accounting}'),
  ('us-cpa-isc', '{information-technology-and-cybersecurity,information-systems-audit-and-controls,internal-controls,data-analytics-and-ai-in-business,risk-management-enterprise,other-assurance-engagements}'),
  ('us-cpa-reg', '{us-federal-individual-tax,us-federal-entity-tax,us-property-transactions-and-basis,us-tax-procedures-and-ethics,withholding-and-payroll-taxes,tax-administration-and-compliance,tax-ethics,business-law-contract,business-law-employment,business-law-companies,business-law-insolvency}'),
  ('us-cpa-tcp', '{us-federal-individual-tax,us-federal-entity-tax,us-property-transactions-and-basis,us-tax-procedures-and-ethics,withholding-and-payroll-taxes,tax-planning}');

DO $$
DECLARE
  n integer;
  missing text;
BEGIN
  SELECT count(*) INTO n FROM tp2_notes;
  IF n <> 2022 THEN RAISE EXCEPTION 'tp2_stop: % listed notes, expected 2022', n; END IF;
  SELECT count(*) INTO n FROM tp2_sets;
  IF n <> 184 THEN RAISE EXCEPTION 'tp2_stop: % listed sets, expected 184', n; END IF;
  SELECT count(*) INTO n FROM tp2_papers;
  IF n <> 82 THEN RAISE EXCEPTION 'tp2_stop: % listed papers, expected 82', n; END IF;
  SELECT count(*) INTO n FROM public.study_topics;
  IF n <> 152 THEN RAISE EXCEPTION 'tp2_stop: % topics, expected 152', n; END IF;
  SELECT count(*) INTO n FROM pg_trigger WHERE tgrelid IN ('public.articles'::regclass, 'public.question_sets'::regclass) AND NOT tgisinternal;
  IF n <> 0 THEN RAISE EXCEPTION 'tp2_stop: % triggers on articles/question_sets, expected 0', n; END IF;
  SELECT count(*) INTO n FROM public.articles a JOIN tp2_notes t ON a.id::text = t.id WHERE a.status = 'published' AND a.topics = '{}';
  IF n <> 2022 THEN RAISE EXCEPTION 'tp2_stop: % listed notes are published and untagged, expected 2022', n; END IF;
  SELECT count(*) INTO n FROM public.question_sets q JOIN tp2_sets t ON q.id::text = t.id WHERE q.status = 'published' AND q.topics = '{}';
  IF n <> 184 THEN RAISE EXCEPTION 'tp2_stop: % listed sets are published and untagged, expected 184', n; END IF;
  SELECT count(*) INTO n FROM public.qualification_papers p JOIN tp2_papers t ON p.slug = t.slug WHERE p.topics = '{}';
  IF n <> 82 THEN RAISE EXCEPTION 'tp2_stop: % listed papers exist and are empty, expected 82', n; END IF;
  SELECT string_agg(s, ',' ORDER BY s) INTO missing FROM unnest(ARRAY['financial-market', 'financial-market', 'financial-management', 'financial-management', 'economics', 'business-management']) AS s
   WHERE NOT EXISTS (SELECT 1 FROM public.study_subjects WHERE slug = s AND kind = 'subject');
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'tp2_stop: subject rows missing: %', missing; END IF;
END $$;

INSERT INTO public.study_topics (slug, subject_slug, name, sort_order, shown) VALUES
  ('cryptocurrency-and-digital-assets', 'financial-market', 'Cryptocurrency and digital assets', 9, true),
  ('trading-and-technical-analysis', 'financial-market', 'Trading and technical analysis', 10, true),
  ('insurance-and-annuities', 'financial-management', 'Insurance and annuities', 21, true),
  ('personal-finance', 'financial-management', 'Personal finance', 22, true),
  ('business-statistics', 'economics', 'Business statistics', 7, true),
  ('business-law-insolvency', 'business-management', 'Business law: insolvency', 21, true);

DO $$
DECLARE
  missing text;
BEGIN
  SELECT string_agg(DISTINCT u, ',' ORDER BY u) INTO missing FROM (
      SELECT unnest(topics) AS u FROM tp2_notes
      UNION ALL SELECT unnest(topics) FROM tp2_sets
      UNION ALL SELECT unnest(topics) FROM tp2_papers) x
   WHERE NOT EXISTS (SELECT 1 FROM public.study_topics s WHERE s.slug = x.u);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'tp2_stop: unknown topics: %', missing; END IF;
END $$;

UPDATE public.qualification_papers p SET topics = t.topics FROM tp2_papers t WHERE p.slug = t.slug AND p.topics = '{}';
UPDATE public.articles a SET topics = t.topics FROM tp2_notes t WHERE a.id::text = t.id AND a.status = 'published' AND a.topics = '{}';
UPDATE public.question_sets q SET topics = t.topics FROM tp2_sets t WHERE q.id::text = t.id AND q.status = 'published' AND q.topics = '{}';

DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.study_topics;
  IF n <> 158 THEN RAISE EXCEPTION 'tp2_check_failed: % topics, expected 158', n; END IF;
  SELECT count(*) INTO n FROM public.articles a JOIN tp2_notes t ON a.id::text = t.id WHERE a.topics = t.topics;
  IF n <> 2022 THEN RAISE EXCEPTION 'tp2_check_failed: % notes tagged as listed, expected 2022', n; END IF;
  SELECT count(*) INTO n FROM public.question_sets q JOIN tp2_sets t ON q.id::text = t.id WHERE q.topics = t.topics;
  IF n <> 184 THEN RAISE EXCEPTION 'tp2_check_failed: % sets tagged as listed, expected 184', n; END IF;
  SELECT count(*) INTO n FROM public.qualification_papers p JOIN tp2_papers t ON p.slug = t.slug WHERE p.topics = t.topics;
  IF n <> 82 THEN RAISE EXCEPTION 'tp2_check_failed: % papers set as listed, expected 82', n; END IF;
  SELECT count(*) INTO n FROM public.articles a WHERE a.topics <> '{}' AND NOT EXISTS (SELECT 1 FROM tp2_notes t WHERE t.id = a.id::text);
  IF n <> 0 THEN RAISE EXCEPTION 'tp2_check_failed: % other notes tagged, expected 0', n; END IF;
END $$;

SELECT 'b|topics|158|notes|2022|sets|184|papers|82';
COMMIT;


-- ----------------------------------------------------------------------------
-- Part C — undo (only with the owner's approval; every tag and paper edit made
-- in the admin since is lost)
-- ----------------------------------------------------------------------------
-- BEGIN;
-- UPDATE public.articles SET topics = '{}' WHERE topics <> '{}';
-- UPDATE public.question_sets SET topics = '{}' WHERE topics <> '{}';
-- UPDATE public.qualification_papers SET topics = '{}' WHERE topics <> '{}';
-- DELETE FROM public.study_topics WHERE slug IN ('cryptocurrency-and-digital-assets', 'trading-and-technical-analysis', 'insurance-and-annuities', 'personal-finance', 'business-statistics', 'business-law-insolvency');
-- COMMIT;
