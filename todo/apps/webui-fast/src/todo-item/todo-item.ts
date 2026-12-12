// Copyright (c) Microsoft Corporation.
// Licensed under the MIT license.

import { FASTElement, observable } from "@microsoft/fast-element";
import { declarativeTemplate } from "@microsoft/fast-element/declarative.js";
import { observerMap } from "@microsoft/fast-element/observer-map.js";

export class TodoItem extends FASTElement {
  @observable assigned = false;
  @observable assigneelabel = "";
  @observable blocked = false;
  @observable blockedlabel = "";
  @observable completed = false;
  @observable description = "";
  @observable duelabel = "";
  @observable duetoday = false;
  @observable hassubtasks = false;
  @observable hastags = false;
  @observable highpriority = false;
  @observable mediumpriority = false;
  @observable overdue = false;
  @observable pending = false;
  @observable prioritylabel = "";
  @observable recurring = false;
  @observable recurringlabel = "";
  @observable selected = false;
  @observable selectionlabel = "";
  @observable statuslabel = "";
  @observable subtaskcountlabel = "";
  @observable subtaskprogresslabel = "";
  @observable tagcountlabel = "";
  @observable tags: Array<Record<string, unknown>> = [];
  @observable title = "";
  @observable todoid = "";
}

void TodoItem.define(
  { name: "todo-item", template: declarativeTemplate() },
  [observerMap()],
);
