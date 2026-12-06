import { Component, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import {
  NzContextMenuService,
  NzDropdownMenuComponent,
  NzDropdownModule,
} from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';

import { ApiService } from '../../../core/api.service';
import { Page, Subject, SubjectCascader } from '../../../core/models';

function formatDay(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) {
    return '';
  }
  const date = new Date(ms);
  const pad = (value: number) => `${value}`.padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface SubjectForm {
  id: number | null;
  level: 1 | 2;
  parentId: number | null;
  parentTitle: string;
  title: string;
  sort: number | null;
}

@Component({
  selector: 'app-admin-subjects',
  imports: [
    FormsModule,
    NzButtonModule,
    NzDropdownModule,
    NzIconModule,
    NzInputModule,
    NzInputNumberModule,
    NzMenuModule,
    NzModalModule,
    NzSkeletonModule,
  ],
  templateUrl: './subjects.html',
  styleUrl: './subjects.scss',
})
export class AdminSubjectsPage implements OnInit {
  private readonly api = inject(ApiService);
  private readonly message = inject(NzMessageService);
  private readonly contextMenu = inject(NzContextMenuService);

  readonly parents = signal<Subject[]>([]);
  readonly childrenByParent = signal<Record<number, Subject[]>>({});
  readonly childrenError = signal<Record<number, boolean>>({});
  readonly childCounts = signal<Record<number, number>>({});
  readonly countsLoaded = signal(false);
  readonly loadingChildren = signal<Record<number, boolean>>({});
  readonly selectedId = signal<number | null>(null);
  readonly loadingParents = signal(true);
  readonly query = signal('');
  readonly saving = signal(false);

  readonly formatDay = formatDay;

  @ViewChild('blankMenu') private blankMenu?: NzDropdownMenuComponent;
  @ViewChild('rowMenu') private rowMenu?: NzDropdownMenuComponent;

  contextParent: Subject | null = null;
  modalVisible = false;
  modalTitle = '';
  nameTouched = false;
  form: SubjectForm = {
    id: null,
    level: 1,
    parentId: null,
    parentTitle: '',
    title: '',
    sort: 0,
  };

  readonly filteredParents = computed(() => {
    const term = this.query().trim().toLowerCase();
    const parents = this.parents();
    if (!term) {
      return parents;
    }
    return parents.filter((parent) => parent.title.toLowerCase().includes(term));
  });

  readonly selectedParent = computed(
    () => this.parents().find((parent) => parent.id === this.selectedId()) ?? null,
  );

  readonly selectedChildren = computed(() => {
    const id = this.selectedId();
    return id === null ? [] : (this.childrenByParent()[id] ?? []);
  });

  readonly totalChildren = computed(() =>
    Object.values(this.childCounts()).reduce((sum, count) => sum + count, 0),
  );

  readonly selectedChildrenLoading = computed(() => {
    const id = this.selectedId();
    return id !== null && this.loadingChildren()[id] === true;
  });

  readonly selectedChildrenError = computed(() => {
    const id = this.selectedId();
    return id !== null && this.childrenError()[id] === true;
  });

  get formValid(): boolean {
    return (this.form.title ?? '').trim().length > 0;
  }

  ngOnInit(): void {
    this.loadParents();
    this.loadCounts();
  }

  childCount(id: number): number | null {
    return this.countsLoaded() ? (this.childCounts()[id] ?? 0) : null;
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.ensureSelection();
  }

  selectParent(parent: Subject): void {
    this.selectedId.set(parent.id);
    this.loadChildren(parent.id);
  }

  openBlankContextMenu(event: MouseEvent): void {
    event.preventDefault();
    if (this.blankMenu) {
      this.contextMenu.create(event, this.blankMenu);
    }
  }

  openRowContextMenu(event: MouseEvent, parent: Subject): void {
    event.preventDefault();
    event.stopPropagation();
    this.selectParent(parent);
    this.contextParent = parent;
    if (this.rowMenu) {
      this.contextMenu.create(event, this.rowMenu);
    }
  }

  addParentFromMenu(): void {
    this.openAddParent();
  }

  addChildFromMenu(): void {
    if (this.contextParent) {
      this.openAddChild(this.contextParent);
    }
  }

  editFromMenu(): void {
    if (this.contextParent) {
      this.openEdit(this.contextParent);
    }
  }

  openAddParent(): void {
    if (this.saving()) {
      return;
    }
    this.form = {
      id: null,
      level: 1,
      parentId: null,
      parentTitle: '',
      title: '',
      sort: 0,
    };
    this.modalTitle = '新增一级分类';
    this.nameTouched = false;
    this.modalVisible = true;
  }

  openAddChild(parent: Subject): void {
    if (this.saving()) {
      return;
    }
    this.form = {
      id: null,
      level: 2,
      parentId: parent.id,
      parentTitle: parent.title,
      title: '',
      sort: 0,
    };
    this.modalTitle = '添加二级主题';
    this.nameTouched = false;
    this.modalVisible = true;
  }

  openEdit(subject: Subject): void {
    if (this.saving()) {
      return;
    }
    const level: 1 | 2 = subject.parentId === -1 ? 1 : 2;
    const parentTitle =
      level === 2
        ? (subject.parentName ??
          this.parents().find((parent) => parent.id === subject.parentId)?.title ??
          '')
        : '';

    this.form = {
      id: subject.id,
      level,
      parentId: level === 2 ? subject.parentId : null,
      parentTitle,
      title: subject.title,
      sort: subject.sort,
    };
    this.modalTitle = level === 1 ? '编辑一级分类' : '编辑二级主题';
    this.nameTouched = false;
    this.modalVisible = true;
  }

  save(): void {
    const title = (this.form.title ?? '').trim();
    if (!title) {
      this.nameTouched = true;
      return;
    }
    if (this.form.level === 2 && this.form.parentId === null) {
      return;
    }
    if (this.saving()) {
      return;
    }

    const level = this.form.level;
    const isEdit = this.form.id !== null;
    const affectedParentId = level === 2 ? this.form.parentId : null;
    const payload: Record<string, unknown> = {
      subjectLevel: level,
      firstLevel: level === 2 ? this.form.parentId : null,
      firstLevelName: level === 1 ? title : this.form.parentTitle,
      secondLevelName: level === 2 ? title : '',
      sort: this.form.sort ?? 0,
    };
    if (this.form.id !== null) {
      payload['id'] = this.form.id;
    }

    this.saving.set(true);
    this.api.post<boolean>('/subject/saveOrUpdate', payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.modalVisible = false;
        this.message.success(isEdit ? '保存成功' : '新增成功');
        this.reloadAfterSave(affectedParentId);
      },
      error: () => this.saving.set(false),
    });
  }

  closeModal(): void {
    if (!this.saving()) {
      this.modalVisible = false;
    }
  }

  private loadParents(): void {
    this.api
      .post<Page<Subject>>('/subject/list', { title: '', pageNum: 1, size: 1000 })
      .subscribe({
        next: (page) => {
          this.parents.set(page.list ?? []);
          this.loadingParents.set(false);
          this.ensureSelection();
        },
        error: () => {
          this.parents.set([]);
          this.loadingParents.set(false);
        },
      });
  }

  private ensureSelection(): void {
    const available = this.filteredParents();
    if (!available.length) {
      this.selectedId.set(null);
      return;
    }

    const current = this.selectedId();
    const next =
      current !== null && available.some((parent) => parent.id === current)
        ? current
        : available[0].id;
    this.selectedId.set(next);
    this.loadChildren(next);
  }

  private loadCounts(): void {
    this.api.get<SubjectCascader[]>('/subject/cascader').subscribe({
      next: (tree) => {
        const counts: Record<number, number> = {};
        for (const parent of tree ?? []) {
          counts[parent.value] = parent.children?.length ?? 0;
        }
        this.childCounts.set(counts);
        this.countsLoaded.set(true);
      },
      error: () => undefined,
    });
  }

  retryChildren(parent: Subject): void {
    this.loadChildren(parent.id);
  }

  private loadChildren(parentId: number): void {
    if (this.childrenByParent()[parentId] || this.loadingChildren()[parentId]) {
      return;
    }

    this.loadingChildren.update((current) => ({ ...current, [parentId]: true }));
    this.childrenError.update((current) => ({ ...current, [parentId]: false }));
    this.api.get<Subject[]>(`/subject/querySubject/${parentId}`).subscribe({
      next: (items) => {
        this.childrenByParent.update((current) => ({
          ...current,
          [parentId]: items ?? [],
        }));
        this.loadingChildren.update((current) => ({ ...current, [parentId]: false }));
      },
      error: () => {
        this.loadingChildren.update((current) => ({ ...current, [parentId]: false }));
        this.childrenError.update((current) => ({ ...current, [parentId]: true }));
      },
    });
  }

  private reloadAfterSave(affectedParentId: number | null): void {
    if (affectedParentId !== null) {
      this.childrenByParent.update((current) => {
        const next = { ...current };
        delete next[affectedParentId];
        return next;
      });
      this.childrenError.update((current) => {
        const next = { ...current };
        delete next[affectedParentId];
        return next;
      });
      this.loadChildren(affectedParentId);
    }
    this.loadCounts();
    this.loadParents();
  }
}
